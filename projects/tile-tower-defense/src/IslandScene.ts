import { torchGoblinFall } from './torch-goblin-fall';
import { recruitEffectSheets } from '../shared/config/recruit-effect-art';
import { unitSpritePresentation } from '../shared/config/unit-sprites';
import { recruitmentCells, recruitmentStacks, isRecruitmentCell } from '../shared/game/recruitment';
import { idleSheets, idleArt } from '../shared/config/idle-art';
import { combatSpeed } from '../shared/game/speed';
import { compactLayout } from './mobile-layout';
import { stagingPresentation, airshipPresentation } from '../shared/config/presentation';
import { campaignBiome } from '../shared/config/biomes';
import { deathSheets, deathPresentation } from '../shared/config/death-art';
import { pathFor } from '../shared/game/paths';
import { t } from './i18n';
import { assetUrl } from './assets';
import { factionArt } from '../shared/config/factions';
import Phaser from 'phaser';
import type { Point } from '../shared/game/model';
import type { Flight } from '../shared/game/world';
import { unitDef } from '../shared/config';
import { fresh, expansionCells, sameCell } from '../shared/game/rules';
import { worldBalance } from '../shared/config/world';
import { worldIslands } from './i18n/content';
import type { GameStore } from './store';
import { images, sheets } from './art';
import { IslandView } from './IslandView';
import { IslandAtmosphere } from './IslandAtmosphere';

interface SceneLoading {
  progress: (value: number) => void;
  complete: () => void;
  failed: (error: Error) => void;
  ready: () => void;
}

interface AirshipBerth {
  ship: Phaser.GameObjects.Container;
  index: number;
  flight?: number;
  returning: boolean;
  parked: boolean;
}

/** One camera and one scene, with up to sixteen independent snapshot renderers. */
export class IslandScene extends Phaser.Scene {
  onRecruit: () => void = () => {};
  private stagingViews = new Map<
    number,
    { signature: string; container: Phaser.GameObjects.Container }
  >();
  onSelect: (point: Point) => void = () => {};
  onInspect: (slot: number) => void = () => {};
  private views: IslandView[] = [];
  private castleLabel?: Phaser.GameObjects.Text;
  private castleSlot?: number;
  private castlePinned = false;
  private atmosphere?: IslandAtmosphere;
  private airships = new Map<number, Phaser.GameObjects.Container>();
  private fleets = new Map<number, AirshipBerth[]>();
  private departures = new Map<number, { origin: Point; started: number }>();
  private flightSnapshots = new Map<number, { elapsed: number; receivedAt: number }>();
  private unsubscribe?: () => void;
  private dragStart?: { x: number; y: number; scrollX: number; scrollY: number };
  private dragged = false;
  private touchPositions = new Map<number, Point>();
  private pinch?: { distance: number; zoom: number; anchor: Point };
  private focused = false;
  private manualCamera = false;
  private framingSignature = '';
  private focusSlot: number | null = null;
  private database?: string;
  private cursors?: Phaser.Types.Input.Keyboard.CursorKeys;
  private assetFailed = false;
  constructor(
    private store: GameStore,
    private loading: SceneLoading,
  ) {
    super('Island');
  }
  preload() {
    this.load.on('progress', (value: number) => this.loading.progress(value));
    this.load.on('loaderror', (file: Phaser.Loader.File) => {
      this.assetFailed = true;
      this.loading.failed(new Error(`Could not load ${file.key}`));
    });
    this.load.once('complete', () => {
      if (!this.assetFailed) {
        this.loading.complete();
      }
    });
    for (const key of images) {
      this.load.image(key, `${assetUrl(`art/${key}.png`)}`);
    }
    for (const [key, sheet] of Object.entries({
      ...sheets,
      ...deathSheets,
      ...idleSheets,
      ...recruitEffectSheets,
    })) {
      this.load.spritesheet(key, `${assetUrl(`art/${key}.png`)}`, {
        frameWidth: sheet.size,
        frameHeight: sheet.size,
      });
    }
  }
  create() {
    // Phaser calls create even after failed downloads. Never expose a partial battlefield.
    if (this.assetFailed) {
      return;
    }
    try {
      this.createBattlefield();
      this.loading.ready();
    } catch (error) {
      this.assetFailed = true;
      this.loading.failed(error instanceof Error ? error : new Error(String(error)));
    }
  }
  private createBattlefield() {
    for (const key of [
      ...images,
      ...Object.keys(sheets),
      ...Object.keys(deathSheets),
      ...Object.keys(idleSheets),
      ...Object.keys(recruitEffectSheets),
    ]) {
      this.textures.get(key).setFilter(Phaser.Textures.FilterMode.NEAREST);
    }
    for (const [key, sheet] of Object.entries(sheets)) {
      this.anims.create({
        key,
        frames: this.anims.generateFrameNumbers(key, { start: 0, end: sheet.frames - 1 }),
        frameRate: 7,
        repeat: -1,
      });
    }
    for (const [key, sheet] of Object.entries(deathSheets)) {
      this.anims.create({
        key,
        frames:
          key === 'death/torch_goblin'
            ? torchGoblinFall(this)
            : this.anims.generateFrameNumbers(key, { start: 0, end: sheet.frames - 1 }),
        frameRate: deathPresentation.framesPerSecond,
        repeat: 0,
      });
    }
    for (const [key, sheet] of Object.entries(idleSheets)) {
      this.anims.create({
        key,
        frames: this.anims.generateFrameNumbers(key, { start: 0, end: sheet.frames - 1 }),
        frameRate: stagingPresentation.idleFramesPerSecond,
        repeat: -1,
      });
    }
    for (const [key, sheet] of Object.entries(recruitEffectSheets)) {
      this.anims.create({
        key,
        frames: this.anims.generateFrameNumbers(key, { start: 0, end: sheet.frames - 1 }),
        frameRate: 14,
        repeat: 0,
      });
    }
    this.atmosphere = new IslandAtmosphere(this);
    const islands = this.store.online
      ? worldIslands
      : [{ slot: 0, name: t('island.yours'), x: 0, y: 0, color: 0x6e9cbe }];
    for (const island of islands) {
      const view = new IslandView(
        this,
        fresh(),
        island,
        this.store.online ? worldIslands[island.slot].faction : 'blue',
      );
      this.views.push(view);
    }
    this.castleLabel = this.add
      .text(0, 0, '', {
        fontFamily: 'Fira',
        fontSize: '12px',
        resolution: 3,
        color: '#465d57',
        backgroundColor: '#f9f7e9',
        padding: { x: 7, y: 4 },
        align: 'center',
        wordWrap: { width: 220 },
      })
      .setOrigin(0.5, 1)
      .setDepth(1800)
      .setVisible(false);
    this.cursors = this.input.keyboard?.createCursorKeys();
    this.input.keyboard?.removeCapture(Phaser.Input.Keyboard.KeyCodes.SPACE);
    const canvas = this.game.canvas;
    // Track browser pointer IDs directly. Phaser touch moves stop at DOM overlays,
    // while pointer capture keeps both fingers attached to their starting canvas.
    const pointerDown = (event: PointerEvent) => {
      if (event.button !== 0 || this.touchPositions.size >= 2) {
        return;
      }
      const pointer = this.canvasPointer(event);
      if (!this.store.ready) {
        return;
      }
      this.showCastleName();
      canvas.setPointerCapture(event.pointerId);
      this.touchPositions.set(pointer.id, { x: pointer.x, y: pointer.y });
      if (this.touchPositions.size === 2) {
        this.manualCamera = true;
        const [a, b] = [...this.touchPositions.values()];
        this.pinch = {
          distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
          zoom: this.cameras.main.zoom,
          anchor: this.cameraPoint((a.x + b.x) / 2, (a.y + b.y) / 2),
        };
        this.dragged = true;
        return;
      }
      this.dragStart = {
        x: pointer.x,
        y: pointer.y,
        scrollX: this.cameras.main.scrollX,
        scrollY: this.cameras.main.scrollY,
      };
      this.dragged = false;
    };
    const pointerMove = (event: PointerEvent) => {
      const pointer = this.canvasPointer(event);
      const tracked = this.touchPositions.has(pointer.id);
      if (!tracked && (event.pointerType !== 'mouse' || event.buttons !== 0)) {
        return;
      }
      if (tracked) {
        this.touchPositions.set(pointer.id, { x: pointer.x, y: pointer.y });
      }
      if (this.pinch && this.touchPositions.size === 2) {
        const [a, b] = [...this.touchPositions.values()];
        const camera = this.cameras.main;
        camera.setZoom(
          Phaser.Math.Clamp(
            (this.pinch.zoom * Math.hypot(a.x - b.x, a.y - b.y)) / this.pinch.distance,
            (this.store.world?.seats.length ?? 4) > 4 ? 0.02 : 0.1,
            2.2,
          ),
        );
        const current = this.cameraPoint((a.x + b.x) / 2, (a.y + b.y) / 2);
        camera.setScroll(
          camera.scrollX + this.pinch.anchor.x - current.x,
          camera.scrollY + this.pinch.anchor.y - current.y,
        );
        return;
      }
      if (tracked && this.dragStart) {
        const dx = pointer.x - this.dragStart.x,
          dy = pointer.y - this.dragStart.y;
        if (Math.hypot(dx, dy) > 5) {
          this.dragged = true;
        }
        if (this.dragged) {
          this.manualCamera = true;
          this.cameras.main.setScroll(
            this.dragStart.scrollX - dx / this.cameras.main.zoom,
            this.dragStart.scrollY - dy / this.cameras.main.zoom,
          );
          return;
        }
      }
      const point = this.cameraPoint(pointer.x, pointer.y);
      if (!tracked && !this.castlePinned) {
        this.showCastleName(this.castleAt(point));
      }
      this.ownView?.setHover(this.ownView.unproject(point.x, point.y));
    };
    const pointerUp = (event: PointerEvent) => {
      const pointer = this.canvasPointer(event);
      if (!this.touchPositions.has(pointer.id)) {
        return;
      }
      this.releasePointer(pointer.id);
      if (canvas.hasPointerCapture(event.pointerId)) {
        canvas.releasePointerCapture(event.pointerId);
      }
      if (
        !this.store.ready ||
        pointer.x < 0 ||
        pointer.y < 0 ||
        pointer.x > this.scale.width ||
        pointer.y > this.scale.height
      ) {
        return;
      }
      if (this.dragged) {
        return;
      }
      const point = this.cameraPoint(pointer.x, pointer.y);
      const castle = this.castleAt(point);
      this.showCastleName(castle, castle !== undefined);
      if (castle !== undefined) {
        return;
      }
      for (let slot = 0; slot < this.views.length; slot++) {
        if (this.store.world?.round && !this.store.world.seats[slot]?.owner) {
          continue;
        }
        const view = this.views[slot],
          cell = view.unproject(point.x, point.y);
        if (view.state.phase === 'lost') {
          continue;
        }
        if (isRecruitmentCell(view.state, cell)) {
          if (view === this.ownView) {
            this.onRecruit();
          } else {
            this.onInspect(slot);
          }
          return;
        }
        if (
          view.state.tiles.some((tile) => sameCell(tile, cell)) ||
          expansionCells(view.state).some((tile) => sameCell(tile, cell))
        ) {
          if (view === this.ownView) {
            view.select(cell);
            this.onSelect(cell);
          } else {
            this.onInspect(slot);
          }
          return;
        }
      }
    };
    const pointerCancel = (event: PointerEvent) => {
      if (!this.touchPositions.has(event.pointerId)) {
        return;
      }
      this.dragged = true;
      this.releasePointer(event.pointerId);
    };
    const cancelGesture = () => {
      this.showCastleName();
      for (const id of this.touchPositions.keys()) {
        if (canvas.hasPointerCapture(id)) {
          canvas.releasePointerCapture(id);
        }
      }
      this.touchPositions.clear();
      this.pinch = undefined;
      this.dragStart = undefined;
      this.dragged = true;
    };
    const pointerLeave = () => {
      if (!this.castlePinned) {
        this.showCastleName();
      }
    };
    const dismissOutside = (event: PointerEvent) => {
      if (event.target !== canvas) {
        this.showCastleName();
      }
    };
    const dismissEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        this.showCastleName();
      }
    };
    canvas.addEventListener('pointerdown', pointerDown);
    canvas.addEventListener('pointermove', pointerMove);
    canvas.addEventListener('pointerup', pointerUp);
    canvas.addEventListener('pointercancel', pointerCancel);
    canvas.addEventListener('lostpointercapture', pointerCancel);
    canvas.addEventListener('pointerleave', pointerLeave);
    document.addEventListener('pointerdown', dismissOutside);
    document.addEventListener('keydown', dismissEscape);
    window.addEventListener('blur', cancelGesture);
    this.scale.on('resize', cancelGesture);
    this.events.once('shutdown', () => {
      cancelGesture();
      canvas.removeEventListener('pointerdown', pointerDown);
      canvas.removeEventListener('pointermove', pointerMove);
      canvas.removeEventListener('pointerup', pointerUp);
      canvas.removeEventListener('pointercancel', pointerCancel);
      canvas.removeEventListener('lostpointercapture', pointerCancel);
      canvas.removeEventListener('pointerleave', pointerLeave);
      document.removeEventListener('pointerdown', dismissOutside);
      document.removeEventListener('keydown', dismissEscape);
      window.removeEventListener('blur', cancelGesture);
      this.scale.off('resize', cancelGesture);
    });
    this.input.on(
      'wheel',
      (pointer: Phaser.Input.Pointer, _objects: unknown, _dx: number, dy: number) => {
        this.showCastleName();
        this.manualCamera = true;
        const anchor = this.cameraPoint(pointer.x, pointer.y);
        this.cameras.main.setZoom(
          Phaser.Math.Clamp(
            this.cameras.main.zoom * Math.exp(-dy * 0.001),
            (this.store.world?.seats.length ?? 4) > 4 ? 0.02 : 0.1,
            2.2,
          ),
        );
        const current = this.cameraPoint(pointer.x, pointer.y);
        this.cameras.main.scrollX += anchor.x - current.x;
        this.cameras.main.scrollY += anchor.y - current.y;
      },
    );
    this.scale.on('resize', this.resize, this);
    this.unsubscribe = this.store.subscribe(() => this.render());
    this.events.on(Phaser.Scenes.Events.POST_UPDATE, this.updateViews, this);
    this.events.once('shutdown', () => {
      this.events.off(Phaser.Scenes.Events.POST_UPDATE, this.updateViews, this);
      this.unsubscribe?.();
      this.scale.off('resize', this.resize, this);
    });
    this.render();
  }
  private canvasPointer(event: PointerEvent) {
    return {
      id: event.pointerId,
      x: this.scale.transformX(event.pageX),
      y: this.scale.transformY(event.pageY),
    };
  }

  private castleAt(point: Point) {
    if (!this.store.ready) {
      return undefined;
    }
    const slot = this.views.findIndex(
      (view, slot) =>
        (!this.store.online || !!this.store.world?.seats[slot]?.owner) &&
        !!view.castleBounds()?.contains(point.x, point.y),
    );
    return slot < 0 ? undefined : slot;
  }
  private showCastleName(slot?: number, pinned = false) {
    this.castleSlot = slot;
    this.castlePinned = pinned;
    this.refreshCastleName();
  }
  private refreshCastleName() {
    const slot = this.castleSlot;
    const seat = slot !== undefined ? this.store.world?.seats[slot] : undefined;
    const bounds = slot !== undefined ? this.views[slot]?.castleBounds() : undefined;
    const visible = this.store.ready && !!bounds && (!this.store.online || !!seat?.owner);
    this.castleLabel?.setVisible(visible);
    if (!visible || !bounds) {
      return;
    }
    const name =
      seat?.name ??
      (seat?.owner ? t('world.captain', { id: seat.owner.slice(-4) }) : t('island.yours'));
    this.castleLabel?.setText(name).setPosition(bounds.centerX, bounds.top - 8);
  }

  // Read current zoom/scroll directly: Phaser's inverse matrix updates at render time.
  private cameraPoint(x: number, y: number): Point {
    const camera = this.cameras.main;
    return {
      x: camera.scrollX + camera.width / 2 + (x - camera.width / 2) / camera.zoom,
      y: camera.scrollY + camera.height / 2 + (y - camera.height / 2) / camera.zoom,
    };
  }

  private releasePointer(id: number) {
    this.touchPositions.delete(id);
    this.pinch = undefined;
    const remaining = this.touchPositions.values().next().value;
    this.dragStart = remaining
      ? {
          ...remaining,
          scrollX: this.cameras.main.scrollX,
          scrollY: this.cameras.main.scrollY,
        }
      : undefined;
    // Keep the gesture consumed until every finger lifts; never build after a pinch.
    if (remaining) {
      this.dragged = true;
    }
  }

  /** Quiet distant battles while the camera visits another island. */
  soundGain(slot: number, point: Point): number {
    const view = this.views[slot];
    const camera = this.cameras?.main;
    if (!view || !camera) {
      return 0;
    }
    const position = view.project(point);
    const bounds = camera.worldView;
    if (!bounds.contains(position.x, position.y)) {
      return 0;
    }
    const distance = Math.hypot(position.x - bounds.centerX, position.y - bounds.centerY);
    return Math.max(0.15, 1 - distance / Math.max(bounds.width, bounds.height));
  }
  private get ownView() {
    return this.views[this.store.online ? (this.store.ownSlot ?? -1) : 0];
  }
  setDraft(kind?: string) {
    this.ownView?.setDraft(kind);
  }
  previewCell(point: Point) {
    this.ownView?.setHover(point);
  }
  clearSelection() {
    this.ownView?.clearSelection();
  }
  focusIsland(slot: number) {
    this.showCastleName();
    const island = this.store.online ? worldIslands[slot] : { x: 0, y: 0 };
    if (!island || !this.cameras.main) {
      return;
    }
    this.manualCamera = false;
    this.focusSlot = slot;
    const bounds = this.views[slot]?.bounds();
    if (bounds) {
      this.frame(bounds.x, bounds.y, bounds.width, bounds.height, 1.4);
    } else {
      this.frame(island.x + 500, island.y + 330, 600, 380, 1.4);
    }
  }
  overview() {
    this.showCastleName();
    if (!this.cameras.main) {
      return;
    }
    if (!this.store.online) {
      this.focusIsland(0);
      return;
    }
    this.manualCamera = false;
    this.focusSlot = null;
    const bounds = this.views
      .filter(
        (_view, slot) =>
          !!this.store.world?.seats[slot] &&
          (!this.store.world.round || this.store.world.seats[slot].owner),
      )
      .map((view) => view.bounds());
    if (!bounds.length) {
      this.focusIsland(0);
      return;
    }
    const left = Math.min(...bounds.map((b) => b.x - b.width / 2)),
      right = Math.max(...bounds.map((b) => b.x + b.width / 2));
    const top = Math.min(...bounds.map((b) => b.y - b.height / 2)),
      bottom = Math.max(...bounds.map((b) => b.y + b.height / 2));
    this.frame((left + right) / 2, (top + bottom) / 2, right - left, bottom - top, 1.4);
  }
  /** Fit the island into the visible battlefield between compact controls. */
  private frame(x: number, y: number, width: number, height: number, maxZoom: number) {
    const screenWidth = this.scale.width,
      screenHeight = this.scale.height;
    const compact = compactLayout.matches;
    const left = 20;
    let right = screenWidth - 20,
      top = 90,
      bottom = screenHeight - 200;
    const dock = document.querySelector<HTMLElement>('.bottom-hud');
    if (dock?.getClientRects().length) {
      bottom = Math.min(bottom, dock.getBoundingClientRect().top - 20);
    }
    if (compact) {
      const bounds = (selector: string) => {
        const element = document.querySelector<HTMLElement>(selector);
        return element?.getClientRects().length ? element.getBoundingClientRect() : undefined;
      };
      const hud = bounds('.hud'),
        dock = bounds('.bottom-hud');
      top = (hud?.bottom ?? 50) + 12;
      bottom = screenHeight - 16;
      if (screenWidth > screenHeight) {
        if (!document.body.classList.contains('dock-collapsed')) {
          right = (dock?.left ?? screenWidth) - 12;
        }
      } else {
        bottom = (dock?.top ?? screenHeight - 180) - 12;
      }
    }
    const availableWidth = Math.max(120, right - left);
    const availableHeight = Math.max(120, bottom - top);
    const zoom = Math.max(
      (this.store.world?.seats.length ?? 4) > 4 ? 0.02 : 0.1,
      Math.min(maxZoom, availableWidth / width, availableHeight / height),
    );
    this.cameras.main
      .setZoom(zoom)
      .centerOn(
        x + (screenWidth / 2 - (left + availableWidth / 2)) / zoom,
        y + (screenHeight / 2 - (top + availableHeight / 2)) / zoom,
      );
  }
  refreshFraming() {
    this.resize();
  }
  private resize() {
    // Preserve the selected island / world overview when rotating the device.
    requestAnimationFrame(() => {
      if (!this.scene.isActive()) {
        return;
      }
      if (this.focusSlot !== null) {
        this.focusIsland(this.focusSlot);
      } else {
        this.overview();
      }
    });
  }
  private render() {
    const biome = this.store.world?.biome ?? campaignBiome(this.store.state.campaign);
    if (this.atmosphere && this.atmosphere.biome !== biome) {
      this.atmosphere.destroy();
      this.atmosphere = new IslandAtmosphere(this, biome);
    }
    if (!this.views.length) {
      return;
    }
    if (this.database !== this.store.destination?.database) {
      this.showCastleName();
      this.database = this.store.destination?.database;
      this.focused = false;
      this.touchPositions.clear();
      this.pinch = undefined;
      this.dragStart = undefined;
      for (const view of this.views) {
        view.reset();
      }
      for (const ship of new Set([
        ...this.airships.values(),
        ...[...this.fleets.values()].flatMap((fleet) => fleet.map((berth) => berth.ship)),
      ])) {
        this.tweens.killTweensOf(ship);
        ship.destroy(true);
      }
      for (const view of this.stagingViews.values()) {
        view.container.destroy(true);
      }
      this.stagingViews.clear();
      this.airships.clear();
      this.fleets.clear();
      this.departures.clear();
      this.flightSnapshots.clear();
    }
    for (let slot = 0; slot < this.views.length; slot++) {
      const seat = this.store.world?.seats[slot];
      const visible = !this.store.online || (!!seat && (!this.store.world?.round || !!seat.owner));
      if (!visible) {
        this.views[slot].reset();
        continue;
      }
      this.views[slot].state = this.store.online ? (seat?.state ?? fresh()) : this.store.state;
      this.views[slot].render();
    }
    this.refreshCastleName();
    if (!this.focused && (!this.store.online || this.store.world)) {
      this.focused = true;
      if (this.store.ownSlot !== null || !this.store.online) {
        this.focusIsland(this.store.ownSlot ?? 0);
      } else {
        this.overview();
      }
    }
    const framing = JSON.stringify(
      this.views.map((view) => [view.state.tiles.length, view.state.phase === 'draft']),
    );
    if (framing !== this.framingSignature) {
      this.framingSignature = framing;
      // Authoritative drafting updates must not undo the player's pan or pinch.
      if (!this.manualCamera && this.touchPositions.size === 0) {
        if (this.focusSlot !== null) {
          this.focusIsland(this.focusSlot);
        } else {
          this.overview();
        }
      }
    }
    this.renderStaging();
    this.renderFleets();
    this.renderFlights();
  }
  private renderStaging() {
    const visible = new Set<number>();
    for (const seat of this.store.world?.seats ?? []) {
      if (
        !this.store.world?.round ||
        !seat.owner ||
        seat.state.phase === 'lost' ||
        ['lobby', 'finished'].includes(this.store.world.round.phase)
      ) {
        continue;
      }
      visible.add(seat.slot);
      const cells = recruitmentCells(seat.state);
      const stacks = recruitmentStacks(seat);
      const signature = JSON.stringify([stacks, cells]);
      const previous = this.stagingViews.get(seat.slot);
      if (previous?.signature === signature) {
        continue;
      }
      previous?.container.destroy(true);
      const container = this.add.container(0, 0).setDepth(700);
      const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
      const layout = stagingPresentation;
      for (const [index, stack] of stacks.entries()) {
        // Legacy occupied edges may have fewer cells; preserve all stacks without moving saved terrain.
        const cell = cells[stack.slot % cells.length] ?? pathFor(seat.state).at(-1)!;
        const point = this.views[seat.slot].project(cell);
        const overflowRow = cells.length ? Math.floor(stack.slot / cells.length) : index;
        point.y -= overflowRow * 42;
        const art = factionArt(unitDef(stack.unit).art, worldIslands[seat.slot].faction);
        const idle = idleArt[art];
        const sheet = idleSheets[idle];
        const soldier = this.add.sprite(point.x, point.y, idle ?? art, 0);
        if (sheet) {
          const size = sheet.size * unitSpritePresentation[stack.unit].scale;
          soldier.setOrigin(0.5, sheet.groundY).setDisplaySize(size, size);
          if (!reducedMotion) {
            soldier.play({ key: idle, startFrame: index % sheet.frames });
          }
        } else {
          soldier
            .setY(point.y - layout.groundOffset)
            .setDisplaySize(layout.unitSize, layout.unitSize);
        }
        container.add(soldier);
        container.add(
          this.add
            .text(point.x + 20, point.y + 8, `×${stack.count}`, {
              fontFamily: 'Fira',
              fontSize: '14px',
              color: '#fff5d6',
              backgroundColor: '#354b43',
              padding: { x: 4, y: 2 },
              resolution: 3,
            })
            .setOrigin(0.5),
        );
      }
      this.stagingViews.set(seat.slot, { signature, container });
    }
    for (const [slot, view] of this.stagingViews) {
      if (!visible.has(slot)) {
        view.container.destroy(true);
        this.stagingViews.delete(slot);
      }
    }
  }
  private berthPosition(slot: number, index: number): Point {
    const corner = this.views[slot].project({ x: 3, y: 3 });
    return {
      x:
        corner.x +
        (index - (worldBalance.maxFlightsPerCaptain - 1) / 2) * airshipPresentation.berthSpacing,
      y: corner.y + airshipPresentation.berthOffsetY,
    };
  }
  private createAirship(slot: number, point: Point) {
    const art = this.add
      .image(0, 0, factionArt('airship', worldIslands[slot].faction))
      .setDisplaySize(airshipPresentation.size, airshipPresentation.size);
    const label = this.add
      .text(0, 54, '', {
        fontFamily: 'Fira',
        fontSize: '12px',
        resolution: 3,
        color: '#445951',
        backgroundColor: '#f8f3de',
        padding: { x: 4, y: 2 },
      })
      .setOrigin(0.5)
      .setVisible(false);
    return this.add.container(point.x, point.y, [art, label]).setDepth(1500);
  }
  private renderFleets() {
    const world = this.store.world;
    if (!world?.round) {
      return;
    }
    for (const seat of world.seats) {
      if (!seat.owner || ['lobby', 'finished'].includes(world.round.phase)) {
        continue;
      }
      if (!this.fleets.has(seat.slot)) {
        this.fleets.set(
          seat.slot,
          Array.from({ length: worldBalance.maxFlightsPerCaptain }, (_, index) => ({
            ship: this.createAirship(seat.slot, this.berthPosition(seat.slot, index)),
            index,
            returning: false,
            parked: false,
          })),
        );
      }
    }
    for (const [slot, fleet] of this.fleets) {
      const visible = !!world.seats[slot]?.owner && world.round.phase !== 'finished';
      for (const berth of fleet) {
        berth.ship.setVisible(
          visible && (berth.flight !== undefined || world.seats[slot].state.phase !== 'lost'),
        );
      }
    }
  }
  private renderFlights() {
    const alive = new Set((this.store.world?.flights ?? []).map((flight) => flight.id));
    // Free berths before assigning this snapshot's new departures.
    for (const [id, ship] of this.airships) {
      if (alive.has(id)) {
        continue;
      }
      const fleet = [...this.fleets].find(([, berths]) =>
        berths.some((berth) => berth.flight === id),
      );
      const berth = fleet?.[1].find((value) => value.flight === id);
      this.tweens.killTweensOf(ship);
      if (fleet && berth) {
        berth.flight = undefined;
        berth.returning = true;
        berth.parked = false;
        (ship.getAt(1) as Phaser.GameObjects.Text).setVisible(false);
        const home = this.berthPosition(fleet[0], berth.index);
        const art = ship.getAt(0) as Phaser.GameObjects.Image;
        art.setFlipX(home.x < ship.x);
        const finish = () => {
          berth.returning = false;
          berth.parked = true;
          ship.setPosition(home.x, home.y);
          art.setFlipX(false).setY(0).setRotation(0);
        };
        if (matchMedia('(prefers-reduced-motion: reduce)').matches || !ship.visible) {
          finish();
        } else {
          this.tweens.add({
            targets: ship,
            x: home.x,
            y: home.y,
            duration: airshipPresentation.returnMilliseconds,
            ease: 'Sine.easeInOut',
            onComplete: finish,
          });
        }
      } else {
        ship.destroy(true);
      }
      this.airships.delete(id);
      this.flightSnapshots.delete(id);
      this.departures.delete(id);
    }
    for (const flight of this.store.world?.flights ?? []) {
      const from = worldIslands[flight.from],
        to = worldIslands[flight.to];
      const snapshot = this.flightSnapshots.get(flight.id);
      if (!snapshot || snapshot.elapsed !== flight.elapsed) {
        this.flightSnapshots.set(flight.id, { elapsed: flight.elapsed, receivedAt: this.time.now });
      }
      let ship = this.airships.get(flight.id);
      if (!ship) {
        const berth = flight.units
          ? this.fleets.get(flight.from)?.find((value) => value.flight === undefined)
          : undefined;
        if (berth) {
          ship = berth.ship;
          this.tweens.killTweensOf(ship);
          const departing = berth.parked && flight.elapsed < 1;
          berth.flight = flight.id;
          berth.returning = false;
          berth.parked = false;
          if (departing) {
            this.departures.set(flight.id, {
              origin: { x: ship.x, y: ship.y },
              started: this.time.now,
            });
          } else {
            const point = this.flightPosition(flight, flight.elapsed);
            ship.setPosition(point.x, point.y);
          }
        } else {
          ship = this.createAirship(flight.from, this.flightPosition(flight, flight.elapsed));
        }
        ship.setVisible(true);
        (ship.getAt(0) as Phaser.GameObjects.Image).setFlipX(to.x < from.x);
        (ship.getAt(1) as Phaser.GameObjects.Text)
          .setText(t('count.troops', { count: flight.count }))
          .setVisible(true);
        this.airships.set(flight.id, ship);
      }
    }
  }
  private flightPosition(flight: Flight, elapsed: number) {
    const from = worldIslands[flight.from],
      to = worldIslands[flight.to];
    const origin = this.store.world?.seats[flight.from]?.state;
    const destination = this.store.world?.seats[flight.to]?.state;
    const berth = this.fleets.get(flight.from)?.find((value) => value.flight === flight.id);
    const start = berth
      ? this.berthPosition(flight.from, berth.index)
      : origin
        ? flight.units
          ? this.views[flight.from].project({ x: 3, y: 3 })
          : this.views[flight.from].project(pathFor(origin)[pathFor(origin).length - 1])
        : { x: from.x + 500, y: from.y + 330 };
    const end = destination
      ? this.views[flight.to].project(pathFor(destination)[0])
      : { x: to.x + 500, y: to.y + 210 };
    const progress = Phaser.Math.Clamp(elapsed / worldBalance.flightSeconds, 0, 1);
    return {
      x: Phaser.Math.Linear(start.x, end.x, progress),
      y: Phaser.Math.Linear(start.y, end.y, progress) - Math.sin(progress * Math.PI) * 70,
    };
  }
  private updateFlights(time: number, delta: number) {
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
    for (const [slot, fleet] of this.fleets) {
      for (const berth of fleet) {
        if (berth.flight !== undefined || berth.returning) {
          continue;
        }
        const point = this.berthPosition(slot, berth.index);
        const bob = reducedMotion ? 0 : Math.sin(time / 900 + berth.index * 1.8) * 3;
        berth.ship.setPosition(point.x, point.y + bob);
        (berth.ship.getAt(0) as Phaser.GameObjects.Image).setY(0).setRotation(0);
        berth.parked = true;
      }
    }
    for (const flight of this.store.world?.flights ?? []) {
      const ship = this.airships.get(flight.id);
      const snapshot = this.flightSnapshots.get(flight.id);
      if (!ship || !snapshot) {
        continue;
      }
      // Brief prediction bridges snapshot gaps; a stalled connection cannot advance indefinitely.
      // Arrival and troop spawning remain entirely server-owned.
      const elapsed =
        snapshot.elapsed +
        Phaser.Math.Clamp((time - snapshot.receivedAt) / 1000, 0, 0.25) *
          (this.store.world ? combatSpeed(this.store.world).multiplier : 1);
      const point = this.flightPosition(flight, elapsed);
      const departure = this.departures.get(flight.id);
      if (departure) {
        const progress = Phaser.Math.Clamp(
          (time - departure.started) / airshipPresentation.takeoffMilliseconds,
          0,
          1,
        );
        const eased = progress * progress * (3 - 2 * progress);
        point.x = Phaser.Math.Linear(departure.origin.x, point.x, eased);
        point.y =
          Phaser.Math.Linear(departure.origin.y, point.y, eased) -
          (reducedMotion ? 0 : Math.sin(progress * Math.PI) * airshipPresentation.takeoffLift);
        if (progress === 1) {
          this.departures.delete(flight.id);
        }
      }
      const blend = 1 - Math.exp(-Math.min(delta, 100) / 65);
      ship.setPosition(
        Phaser.Math.Linear(ship.x, point.x, blend),
        Phaser.Math.Linear(ship.y, point.y, blend),
      );
      const art = ship.getAt(0) as Phaser.GameObjects.Image;
      const phase = time / 650 + flight.id * 1.7;
      art.setY(reducedMotion ? 0 : Math.sin(phase) * 1.5);
      art.setRotation(reducedMotion ? 0 : Math.sin(phase * 0.7) * 0.018);
    }
  }
  private updateViews(time: number) {
    const camera = this.cameras.main;
    const topLeft = this.cameraPoint(0, 0);
    const bottomRight = this.cameraPoint(camera.width, camera.height);
    for (const view of this.views) {
      view.update(time, topLeft, bottomRight);
    }
  }

  update(time: number, delta: number) {
    this.atmosphere?.update(delta);
    this.updateFlights(time, delta);
    if (
      !this.store.ready ||
      !this.cursors ||
      ['INPUT', 'SELECT'].includes(document.activeElement?.tagName ?? '')
    ) {
      return;
    }
    if (
      this.cursors.left.isDown ||
      this.cursors.right.isDown ||
      this.cursors.up.isDown ||
      this.cursors.down.isDown
    ) {
      this.manualCamera = true;
    }
    const speed = (delta * 0.8) / this.cameras.main.zoom;
    if (this.cursors.left.isDown) {
      this.cameras.main.scrollX -= speed;
    }
    if (this.cursors.right.isDown) {
      this.cameras.main.scrollX += speed;
    }
    if (this.cursors.up.isDown) {
      this.cameras.main.scrollY -= speed;
    }
    if (this.cursors.down.isDown) {
      this.cameras.main.scrollY += speed;
    }
  }
}
