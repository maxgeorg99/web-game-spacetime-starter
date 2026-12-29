import { spacedSprites } from './sprite-spacing';
import { IslandPawns } from './IslandPawns';
import { monkHealArt, monkHealEffectArt } from '../shared/config/recruit-effect-art';
import { hasAbility, royalGuard, recruitSpeedMultiplier } from '../shared/game/recruit-effects';
import { recruitEffects } from '../shared/config/recruit-effects';
import { farmStagingCells, recruitmentCells } from '../shared/game/recruitment';
import { unitSpritePresentation } from '../shared/config/unit-sprites';
import { biomeDef, campaignBiome } from '../shared/config/biomes';
import {
  deathArt,
  deathOffsets,
  deathPresentation,
  deathImpacts,
  type DeathImpact,
} from '../shared/config/death-art';
import { tileImage } from './terrain-art';
import { entranceProtection } from '../shared/game/unit-balance';
import { pathFor, pathExtensions, extensionAt } from '../shared/game/paths';
import { mageAspect, mageMastered } from '../shared/game/magic';
import { magicColors } from '../shared/config/magic';
import {
  landmarkArt,
  ruinedIsland,
  watchtowerGroundY,
  uiIcons,
  recruitEffectPresentation,
} from '../shared/config/presentation';
import { discoveries, rarityColors, terrainBonuses } from '../shared/config/drafting';
import type { TileId } from '../shared/config';
import { placementEffect } from '../shared/game/rules';
import { t } from './i18n';
import { factionArt, factions, type Faction } from '../shared/config/factions';
import { crews } from '../shared/config/crews';
import type { Side } from '../shared/config/teams';
import { crewOrigin, pickTile, projectTile } from './island-projection';
import { worldIslands } from '../shared/config/world';
import Phaser from 'phaser';
import { holyBoltArt, tileDef, towerDef } from '../shared/config';
import { fighterDef } from '../shared/game/teams';
import { distance, effectiveStats, expansionCells, position, sameCell } from '../shared/game/rules';
import type { Point, Projectile, State } from '../shared/game/model';
import type { CombatFrame } from './combat-playback';

type Actor = {
  from: Point;
  to?: Point;
  sprite: Phaser.GameObjects.Sprite;
  bar: Phaser.GameObjects.Graphics;
  barY: number;
  heal?: Phaser.GameObjects.Sprite;
  healMark?: Phaser.GameObjects.Graphics;
  castObserved?: boolean;
  castUntil?: number;
  burn?: { badge: Phaser.GameObjects.Container; count: Phaser.GameObjects.Text };
};

type ShotPose = Point & { rotation?: number };
type FlyingShot = { sprite: Phaser.GameObjects.Image; from: ShotPose; to: ShotPose };

export class IslandView {
  selected?: Point;

  private pawns: IslandPawns;
  private land!: Phaser.GameObjects.Container;
  private projectiles = new Map<number, FlyingShot>();
  private displayed?: State;
  private destination?: State;
  private highlight!: Phaser.GameObjects.Graphics;
  private actors = new Map<number, Actor>();
  private bodies = new Set<Phaser.GameObjects.Sprite>();
  private effects = new Set<Phaser.GameObjects.GameObject>();
  private lastNextId = 0;
  private landKey = '';
  private pawnLayoutKey = '';
  private selectionKey = '';
  private landBounds?: ReturnType<IslandView['bounds']>;
  private reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  private catapults = new Map<number, Phaser.GameObjects.Image>();
  private castle?: Phaser.Geom.Rectangle;

  private hover?: Point;
  private draftKind?: TileId;
  private previewLabel?: Phaser.GameObjects.Container;
  private previewSignature = '';
  private knownTiles = new Set<string>();
  private lastImpacts: unknown;
  private seenRecruitEvents = new Set<number>();
  constructor(
    private scene: Phaser.Scene,
    public state: State,
    private classicOrigin: Point & { slot: number },
    private faction: Faction,
  ) {
    this.origin = classicOrigin;
    this.pawns = new IslandPawns(scene, faction, (cell) => this.project(cell));
    this.land = this.add.container(0, 0);
    this.highlight = this.add.graphics().setDepth(999);
  }
  private side?: Side;
  private origin: Point;
  private teamSize = 0;
  get mirrored() {
    return this.side === 'B';
  }
  private ownRoad = false;
  private get showDraft() {
    return this.state.phase === 'draft' && (!this.side || this.ownRoad);
  }
  setSide(side: Side | undefined, ownRoad: boolean, size: number) {
    if (this.side !== side || (side && (this.teamSize !== size || this.ownRoad !== ownRoad))) {
      this.reset();
      this.side = side;
      this.teamSize = size;
      this.origin = side ? crewOrigin(side, size) : this.classicOrigin;
    }
    this.ownRoad = ownRoad;
  }
  reset() {
    this.clearBattlefield();
    this.lastNextId = 0;
    this.catapults.clear();
    this.castle = undefined;
    this.land.removeAll(true);
    this.landKey = '';
    this.selectionKey = '';
    this.landBounds = undefined;
    this.knownTiles.clear();
    this.draftKind = undefined;
    this.selected = undefined;
    this.hover = undefined;
    this.previewLabel?.setVisible(false);
    this.highlight.clear();
  }
  private clearBattlefield() {
    this.pawns.reset();
    this.displayed = undefined;
    this.destination = undefined;
    for (const body of this.bodies) {
      this.removeBody(body);
    }
    for (const effect of this.effects) {
      this.tweens.killTweensOf(effect);
      effect.destroy();
    }
    this.seenRecruitEvents.clear();
    this.lastImpacts = undefined;
    for (const actor of this.actors.values()) {
      actor.sprite.destroy();
      this.removeActorOverlays(actor);
    }
    this.actors.clear();
    for (const { sprite } of this.projectiles.values()) {
      sprite.destroy();
    }
    this.projectiles.clear();
  }
  private removeActorOverlays(actor: Actor) {
    actor.bar.destroy();
    actor.burn?.badge.destroy();
    for (const effect of [actor.heal, actor.healMark]) {
      if (effect) {
        this.tweens.killTweensOf(effect);
        effect.destroy();
      }
    }
  }
  private trackEffect<T extends Phaser.GameObjects.GameObject>(effect: T): T {
    this.effects.add(effect);
    effect.once(Phaser.GameObjects.Events.DESTROY, () => this.effects.delete(effect));
    return effect;
  }
  private removeBody(body: Phaser.GameObjects.Sprite) {
    this.scene.tweens.killTweensOf(body);
    body.removeAllListeners();
    body.destroy();
    this.bodies.delete(body);
  }
  private drawDeathImpact(point: Point, flipped: boolean, impact: DeathImpact) {
    const direction = flipped ? -1 : 1;
    const sparks = this.trackEffect(
      this.add
        .graphics()
        .setPosition(point.x + direction * impact.x, point.y + impact.y)
        .setDepth(500 + point.y / 10),
    );
    const blast = impact.kind === 'blast';
    const fire = blast || impact.kind === 'embers';
    const dust = impact.kind === 'dust';
    const color = fire ? 0xff932d : dust ? 0xd5b282 : 0xffcf43;
    const highlight = fire ? 0xffed78 : dust ? 0xffedc1 : 0xfffaaf;
    // Snap to six poses so the flecks move in steps like the sprite frames.
    let lastStep = -1;
    const draw = (step: number) => {
      if (step === lastStep) {
        return;
      }
      lastStep = step;
      sparks.clear();
      for (const side of [-1, 1]) {
        for (let i = 0; i < 3; i++) {
          const age = step + (i === 1 ? 1 : 0);
          if (age >= 6) {
            continue;
          }
          const x = side * (fire ? (blast ? 15 : 4) + i * 4 + age * 2 : 10 + i * 3 + age * 2);
          const y = fire
            ? (blast ? -14 + i * 6 : 0) - age * (4 - i) - (side === 1 ? 3 : 0)
            : Math.round(age * (age - 5) * (dust ? 0.6 : 1.2)) - i * 2;
          const size = age < 3 ? (dust ? 4 : 3) : 2;
          sparks.fillStyle(color).fillRect(x, y, size, size);
          if (age < 4) {
            sparks.fillStyle(highlight).fillRect(x, y - 1, size - 1, 2);
          }
        }
      }
    };
    draw(0);
    this.tweens.add({
      targets: sparks,
      alpha: 0,
      duration: fire ? 340 : 240,
      onUpdate: (tween: Phaser.Tweens.Tween) => draw(Math.floor(tween.progress * 6)),
      onComplete: () => sparks.destroy(),
    });
  }
  private animateDeath(sprite: Phaser.GameObjects.Sprite, point: Point) {
    const key = deathArt[sprite.texture.key];
    if (!key || this.reducedMotion.matches) {
      sprite.destroy();
      return;
    }
    if (this.bodies.size >= deathPresentation.maxBodies) {
      const oldest = this.bodies.values().next().value;
      if (oldest) {
        this.removeBody(oldest);
      }
    }
    const position = this.project(point);
    const width = sprite.displayWidth;
    const height = sprite.displayHeight;
    sprite.anims.stop();
    sprite.clearTint().setTexture(key, 0).setDisplaySize(width, height);
    sprite.setPosition(position.x, position.y).setDepth(499 + position.y / 10);
    const offsets = deathOffsets[key];
    if (offsets) {
      const alignShadow = () => {
        const [dx, dy] = offsets[Number(sprite.frame.name)];
        sprite.setPosition(
          position.x - dx * sprite.scaleX * (sprite.flipX ? -1 : 1),
          position.y - dy * sprite.scaleY,
        );
      };
      alignShadow();
      sprite.on(Phaser.Animations.Events.ANIMATION_UPDATE, alignShadow);
    }
    const impact = deathImpacts[key];
    if (impact) {
      sprite.on(Phaser.Animations.Events.ANIMATION_UPDATE, () => {
        if (Number(sprite.frame.name) === impact.frame) {
          this.drawDeathImpact(position, sprite.flipX, impact);
        }
      });
    }
    this.bodies.add(sprite);
    sprite.once(Phaser.Animations.Events.ANIMATION_COMPLETE, () => {
      this.tweens.add({
        targets: sprite,
        alpha: 0,
        delay: impact?.hold ?? deathPresentation.holdMilliseconds,
        duration: impact?.fade ?? deathPresentation.fadeMilliseconds,
        onComplete: () => this.removeBody(sprite),
      });
    });
    sprite.play(key);
  }
  private showDraftPreview(
    rows: { text: string; icon?: keyof typeof uiIcons; muted?: boolean }[],
    point: Point,
  ) {
    this.previewLabel ??= this.add.container(0, 0).setDepth(1100);
    const signature = JSON.stringify(rows);
    if (signature !== this.previewSignature) {
      this.previewSignature = signature;
      this.previewLabel.removeAll(true);
      const background = this.add.graphics();
      this.previewLabel.add(background);
      let y = 10;
      let width = 0;
      for (const row of rows) {
        const text = this.add.text(row.icon ? 38 : 12, y, row.text, {
          fontFamily: 'Fira',
          fontSize: row.muted ? '12px' : '13px',
          color: row.muted ? '#c3cfc3' : '#fff7db',
          wordWrap: { width: 220, useAdvancedWrap: true },
        });
        const height = Math.max(22, text.height);
        if (row.icon) {
          const icon = this.add.image(23, y + height / 2, uiIcons[row.icon]);
          const scale = 20 / Math.max(icon.width, icon.height);
          icon.setScale(scale);
          this.previewLabel.add(icon);
        }
        text.y += (height - text.height) / 2;
        this.previewLabel.add(text);
        width = Math.max(width, text.x + text.width + 12);
        y += height + 4;
      }
      const height = y + 6;
      background.fillStyle(0x243e39, 0.97).fillRoundedRect(0, 0, width, height, 8);
      this.previewLabel.setSize(width, height);
    }
    this.previewLabel
      .setPosition(point.x - this.previewLabel.width / 2, point.y - 38 - this.previewLabel.height)
      .setVisible(true);
  }

  private get add() {
    return this.scene.add;
  }
  private get tweens() {
    return this.scene.tweens;
  }
  setDraft(kind?: string) {
    if (this.draftKind === kind) {
      return;
    }
    this.draftKind = kind as TileId | undefined;
    this.drawSelection();
  }
  setHover(point?: Point) {
    if (this.hover?.x === point?.x && this.hover?.y === point?.y) {
      return;
    }
    this.hover = point;
    this.drawSelection();
  }
  select(point: Point) {
    this.selected = point;
    this.drawSelection();
  }
  project(p: Point) {
    return projectTile(this.origin, this.mirrored, p);
  }
  unproject(x: number, y: number): Point {
    return pickTile(this.origin, this.mirrored, x, y);
  }
  castleBounds() {
    return this.castle;
  }
  clearSelection() {
    this.selected = undefined;
    this.drawSelection();
  }
  private polygon(g: Phaser.GameObjects.Graphics, points: number[][], color: number, alpha = 1) {
    g.fillStyle(color, alpha).fillPoints(
      points.map(([x, y]) => new Phaser.Math.Vector2(x, y)),
      true,
    );
  }
  bounds() {
    const cells = [
      ...this.state.tiles,
      ...recruitmentCells(this.state),
      ...(this.showDraft ? pathExtensions(this.state).flatMap((option) => option.land) : []),
    ];
    const points = cells.map((p) => this.project(p));
    const left = Math.min(...points.map((p) => p.x)) - (this.side === 'A' ? 148 : 80);
    const right = Math.max(...points.map((p) => p.x)) + (this.mirrored ? 148 : 80);
    const top = Math.min(...points.map((p) => p.y)) - 100;
    const bottom =
      Math.max(...points.map((p) => p.y)) + (this.side ? 148 : this.state.path ? 110 : 85);
    return {
      x: (left + right) / 2,
      y: (top + bottom) / 2,
      width: right - left,
      height: bottom - top,
    };
  }
  private drawLand() {
    this.landBounds = this.bounds();
    this.catapults.clear();
    this.castle = undefined;
    this.land.removeAll(true);
    const s = this.state;
    const biome = campaignBiome(s.campaign);
    const defeated = s.phase === 'lost';
    const road = pathFor(s);
    const keep = road[road.length - 1];
    const reserved = recruitmentCells(s);
    const farm = farmStagingCells(reserved);
    const hut = farm.at(-1);
    const list = [
      ...s.tiles.filter((tile) => !reserved.some((cell) => sameCell(cell, tile))),
      ...reserved.map((cell) => ({ ...cell, kind: 'meadow' as const })),
    ].sort((a, b) => a.x + a.y - (b.x + b.y) || a.x - b.x);
    for (const tile of list) {
      const point = this.project(tile);
      const { x, y } = point;
      const roadIndex = road.findIndex((cell) => sameCell(cell, tile));
      const path = roadIndex >= 0;
      const recruitment = reserved.some((cell) => sameCell(cell, tile));
      const farmTile = farm.some((cell) => sameCell(cell, tile));
      const surface = defeated
        ? path
          ? 'ruin'
          : 'ash'
        : recruitment
          ? farmTile
            ? 'meadow'
            : 'staging'
          : path
            ? 'road'
            : tile.kind;
      this.land.add(tileImage(this.scene, biome, surface, tile, point));
      const core = sameCell(tile, keep);
      if (defeated) {
        if (core) {
          const g = this.add.graphics();
          this.drawRuinedKeep(g, x, y);
          this.land.add(g);
        }
        continue;
      }
      if (hut && sameCell(tile, hut)) {
        this.land.add(
          this.add
            .image(x, y - 3, 'mill')
            .setOrigin(0.5, 0.88)
            .setDisplaySize(36, 54),
        );
      }
      const tower = s.towers.find((t) => sameCell(t, tile));
      const building = tower?.constructionTicks ? undefined : tower;
      if (tower?.constructionTicks) {
        const site = this.add.graphics();
        site.fillStyle(0x513a2b, 0.65).fillEllipse(x, y + 6, 48, 23);
        this.polygon(
          site,
          [
            [x - 23, y + 5],
            [x, y - 6],
            [x + 23, y + 5],
            [x, y + 16],
          ],
          0xc49b64,
        );
        site.lineStyle(3, 0x735037);
        for (const dx of [-19, 19]) {
          site.lineBetween(x + dx, y + 6, x + dx, y - 8);
        }
        site.lineBetween(x - 19, y - 8, x + 19, y - 8);
        this.land.add(site);
        continue;
      }
      if (recruitment) {
        continue;
      }
      if (path && s.path) {
        const protection = entranceProtection(roadIndex);
        if (protection > 0) {
          const g = this.add.graphics();
          this.polygon(
            g,
            [
              [x - 44, y],
              [x, y - 22],
              [x + 44, y],
              [x, y + 22],
            ],
            0x55cee2,
            protection * 0.92,
          );
          g.lineStyle(2, 0xb6fcff, protection)
            .lineBetween(x - 42, y, x, y - 21)
            .lineBetween(x, y - 21, x + 42, y);
          if (roadIndex === 0) {
            this.polygon(
              g,
              [
                [x - 11, y - 7],
                [x, y - 10],
                [x + 11, y - 7],
                [x + 9, y + 3],
                [x, y + 10],
                [x - 9, y + 3],
              ],
              0x245067,
            );
            this.polygon(
              g,
              [
                [x - 8, y - 5],
                [x, y - 7],
                [x + 8, y - 5],
                [x + 6, y + 2],
                [x, y + 7],
                [x - 6, y + 2],
              ],
              0xd3fcff,
            );
            this.polygon(
              g,
              [
                [x, y - 7],
                [x + 8, y - 5],
                [x + 6, y + 2],
                [x, y + 7],
              ],
              0x68ddea,
            );
          }
          this.land.add(g);
        }
      }
      const def = tileDef(tile.kind);
      const art = core
        ? 'keep'
        : building
          ? building.kind === 'sentinel'
            ? `mage-${mageAspect(building)}`
            : towerDef(building.kind).art
          : 'art' in def
            ? def.art
            : undefined;
      if (art) {
        const g = this.add.graphics();
        g.fillStyle(0x152331, 0.28).fillEllipse(x, y + 5, core ? 74 : 45, core ? 30 : 19);
        if (!path && discoveries[tile.kind].rarity !== 'common') {
          g.lineStyle(2, rarityColors[discoveries[tile.kind].rarity], 0.9).strokeEllipse(
            x,
            y,
            60,
            28,
          );
        }
        if (building?.kind === 'sentinel') {
          const color = magicColors[mageAspect(building)];
          g.lineStyle(2, color, 0.85).strokeEllipse(x, y + 3, 42, 20);
          if (mageMastered(building)) {
            g.lineStyle(2, color, 0.55).strokeEllipse(x, y + 3, 56, 28);
            for (const dx of [-24, 24]) {
              g.fillStyle(color).fillCircle(x + dx, y + 3, 3);
            }
          }
        }
        this.land.add(g);
      }
      if (building && tile.kind === 'watchpost') {
        const platform = landmarkArt['tiles/watchpost'];
        this.land.add(
          this.add
            .image(x, y + 10, 'tiles/watchpost')
            .setOrigin(0.5, platform.groundY)
            .setDisplaySize(platform.width, platform.width),
        );
      }
      if (art) {
        const sprite = this.add
          .image(
            x,
            y + 10,
            factionArt(
              art,
              building?.builder !== undefined
                ? worldIslands[building.builder].faction
                : this.faction,
            ),
            0,
          )
          .setOrigin(0.5, 1);
        const width = core
          ? 92
          : art === 'catapult'
            ? 70
            : building
              ? 48
              : (landmarkArt[art]?.width ?? 58);
        if (landmarkArt[art]) {
          sprite.setOrigin(0.5, landmarkArt[art].groundY);
        }
        if (building?.kind === 'watchtower' || building?.kind === 'sentinel') {
          sprite.setOrigin(0.5, watchtowerGroundY);
        }
        if (building?.kind === 'holy') {
          sprite.setOrigin(0.5, 310 / 320);
        }
        if (building?.kind === 'catapult') {
          sprite.setOrigin(0.5, 0.78);
          this.catapults.set(building.id, sprite);
        }
        if (core || building) {
          sprite.setFlipX(this.mirrored);
        }
        sprite.setDisplaySize(width, (width * sprite.height) / sprite.width);
        if (core) {
          this.castle = sprite.getBounds();
        }
        this.land.add(sprite);
      }
    }
    const marker = this.project(defeated ? keep : road[0]);
    const crew = this.side && crews[biome][this.side];
    const markerX = marker.x - (crew && !defeated ? (this.mirrored ? -29 : 29) : 0);
    const markerY = marker.y + (defeated ? 24 : crew ? -56 : -80);
    if (crew) {
      this.land.add(this.add.image(markerX - 20, markerY, crew.art).setDisplaySize(24, 24));
    }
    this.land.add(
      this.add
        .text(
          markerX + (crew ? 12 : 0),
          markerY,
          crew && s.district
            ? `${s.district.slot + 1} ${defeated ? '×' : '↓'}`
            : t(defeated ? 'wave.destroyed' : 'island.incoming'),
          {
            fontFamily: 'Fira',
            resolution: Math.max(2, window.devicePixelRatio * 2),
            fontSize: '13px',
            fontStyle: 'bold',
            color: defeated ? '#f5e8d5' : this.ownRoad && crew ? '#ffda80' : '#dcfcff',
            backgroundColor: defeated ? '#453738' : (crew?.banner ?? '#164250'),
            padding: { x: 6, y: 4 },
          },
        )
        .setOrigin(0.5),
    );
  }
  private drawRuinedKeep(g: Phaser.GameObjects.Graphics, x: number, y: number) {
    const { cliffLeft, stone, rubble } = ruinedIsland;
    g.fillStyle(cliffLeft).fillEllipse(x, y + 3, 77, 35);
    this.polygon(
      g,
      [
        [x - 29, y + 2],
        [x - 29, y - 22],
        [x - 20, y - 26],
        [x - 12, y - 17],
        [x - 6, y - 21],
        [x - 6, y - 7],
        [x - 14, y + 9],
      ],
      stone,
    );
    this.polygon(
      g,
      [
        [x + 5, y + 5],
        [x + 10, y - 10],
        [x + 17, y - 8],
        [x + 22, y - 15],
        [x + 31, y - 10],
        [x + 31, y + 2],
        [x + 18, y + 12],
      ],
      stone,
    );
    g.lineStyle(2, cliffLeft)
      .lineBetween(x - 27, y - 12, x - 10, y - 5)
      .lineBetween(x + 15, y - 2, x + 29, y - 6);
    g.fillStyle(rubble)
      .fillRect(x - 5, y + 1, 9, 6)
      .fillRect(x - 18, y + 11, 8, 4);
    g.fillStyle(factions[this.faction].color, 0.8).fillTriangle(
      x + 2,
      y + 7,
      x + 12,
      y + 13,
      x - 5,
      y + 15,
    );
    this.castle = new Phaser.Geom.Rectangle(x - 32, y - 27, 64, 44);
  }
  private drawSelection() {
    if (!this.highlight) {
      return;
    }
    const g = this.highlight;
    g.clear();
    this.previewLabel?.setVisible(false);
    if (this.state.phase === 'lost') {
      return;
    }
    if (this.showDraft && this.state.path) {
      const entry = this.project(pathFor(this.state)[0]);
      for (const option of pathExtensions(this.state)) {
        const end = this.project(option.entrance);
        const selected = !!this.hover && sameCell(this.hover, option.entrance);
        const color = selected ? 0xffdc85 : 0xe7dbb5;
        for (const cell of option.path) {
          const p = this.project(cell);
          this.polygon(
            g,
            [
              [p.x - 43, p.y],
              [p.x, p.y - 21],
              [p.x + 43, p.y],
              [p.x, p.y + 21],
            ],
            color,
            selected ? 0.5 : 0.16,
          );
        }
        g.lineStyle(selected ? 4 : 2, color, 0.9).lineBetween(entry.x, entry.y, end.x, end.y);
        const angle = Math.atan2(end.y - entry.y, end.x - entry.x);
        g.fillStyle(color, 1).fillTriangle(
          end.x,
          end.y,
          end.x - 18 * Math.cos(angle - 0.5),
          end.y - 18 * Math.sin(angle - 0.5),
          end.x - 18 * Math.cos(angle + 0.5),
          end.y - 18 * Math.sin(angle + 0.5),
        );
        g.lineStyle(3, color, 0.9).strokeEllipse(end.x, end.y, 76, 38);
      }
    }
    if (this.showDraft) {
      for (const cell of expansionCells(this.state)) {
        const p = this.project(cell);
        g.lineStyle(1, 0xf7ebc0, 0.8).strokePoints(
          [
            new Phaser.Math.Vector2(p.x - 44, p.y),
            new Phaser.Math.Vector2(p.x, p.y - 22),
            new Phaser.Math.Vector2(p.x + 44, p.y),
            new Phaser.Math.Vector2(p.x, p.y + 22),
          ],
          true,
        );
      }
    }
    if (this.showDraft && this.draftKind && this.hover) {
      const cell = this.hover,
        p = this.project(cell);
      const valid = expansionCells(this.state).some((other) => sameCell(cell, other));
      const color = valid ? rarityColors[discoveries[this.draftKind].rarity] : 0xc57263;
      this.polygon(
        g,
        [
          [p.x - 44, p.y],
          [p.x, p.y - 22],
          [p.x + 44, p.y],
          [p.x, p.y + 22],
        ],
        color,
        0.65,
      );
      let rows: { text: string; icon?: keyof typeof uiIcons; muted?: boolean }[] = [
        { text: t('draft.invalid') },
      ];
      if (valid) {
        const extension = extensionAt(this.state, cell);
        if (extension) {
          for (const land of extension.land) {
            const p = this.project(land);
            const road = extension.path.some((q) => sameCell(q, land));
            this.polygon(
              g,
              [
                [p.x - 43, p.y],
                [p.x, p.y - 21],
                [p.x + 43, p.y],
                [p.x, p.y + 21],
              ],
              road
                ? biomeDef(campaignBiome(this.state.campaign)).road
                : sameCell(land, extension.discovery)
                  ? color
                  : biomeDef(campaignBiome(this.state.campaign)).terrain.meadow,
              0.55,
            );
          }
        }
        const effect = placementEffect(this.state, this.draftKind, cell);
        rows = [];
        if (effect.gold > 0) {
          rows.push({ icon: 'gold', text: t('draft.incomeGain', { amount: effect.gold }) });
        }
        if (effect.meat > 0) {
          rows.push({ icon: 'meat', text: t('draft.incomeGain', { amount: effect.meat }) });
        }
        if (effect.towers > 0) {
          rows.push({ icon: 'damage', text: t('draft.blessing', { count: effect.towers }) });
        }
        if (effect.hastened > 0) {
          rows.push({ icon: 'speed', text: t('draft.haste', { count: effect.hastened }) });
        }
        if (effect.range > 0) {
          rows.push({ icon: 'range', text: t('draft.perch') });
        }
        if (effect.healing > 0) {
          rows.push({ icon: 'health', text: t('draft.healing', { count: effect.healing }) });
        }
        if (this.draftKind === 'meadow') {
          rows.push({ icon: 'defense', text: t('tower.buildable') });
        }
        if (
          (this.draftKind === 'shrine' && !effect.towers) ||
          (this.draftKind === 'windmill' && !effect.hastened)
        ) {
          rows.push({ text: t('draft.noTowerBonus'), muted: true });
        }
        if (extension) {
          rows.push({
            text: t('draft.pathPreview', {
              count: extension.path.length,
              land: extension.land.length,
            }),
            muted: true,
          });
        }
        rows.push({ text: t('draft.confirm'), muted: true });
        for (const other of this.state.tiles) {
          const range =
            this.draftKind === 'shrine'
              ? terrainBonuses.shrineRadius
              : this.draftKind === 'windmill'
                ? terrainBonuses.windmillRadius
                : 1.01;
          const source = extension?.discovery ?? cell;
          if (Math.hypot(other.x - source.x, other.y - source.y) <= range) {
            const target = this.project(other);
            g.lineStyle(2, color, 0.8).lineBetween(p.x, p.y, target.x, target.y);
            g.strokeEllipse(target.x, target.y, 72, 36);
          }
        }
      }
      this.showDraftPreview(rows, p);
    }
    for (const [cell, color] of [
      [this.hover, 0xffffff],
      [this.selected, 0xffdc85],
    ] as const) {
      if (cell) {
        if (
          !this.state.tiles.some((t) => sameCell(t, cell)) &&
          !expansionCells(this.state).some((t) => sameCell(t, cell))
        ) {
          continue;
        }
        const p = this.project(cell);
        g.lineStyle(3, color, 0.9).strokePoints(
          [
            new Phaser.Math.Vector2(p.x - 44, p.y),
            new Phaser.Math.Vector2(p.x, p.y - 22),
            new Phaser.Math.Vector2(p.x + 44, p.y),
            new Phaser.Math.Vector2(p.x, p.y + 22),
          ],
          true,
        );
      }
    }
    const tower = this.state.towers.find((t) => this.selected && sameCell(t, this.selected));
    if (tower) {
      const p = this.project(tower),
        range = effectiveStats(tower, this.state).range;
      g.lineStyle(2, 0xffecab, 0.7).strokeEllipse(p.x, p.y, range * 130, range * 65);
    }
  }
  update(topLeft: Point, bottomRight: Point, delta: number, frame?: CombatFrame) {
    const bounds = this.landBounds;
    if (bounds) {
      this.land.setVisible(
        bounds.x + bounds.width / 2 >= topLeft.x &&
          bounds.x - bounds.width / 2 <= bottomRight.x &&
          bounds.y + bounds.height / 2 >= topLeft.y &&
          bounds.y - bounds.height / 2 <= bottomRight.y,
      );
    }
    if (this.state.phase === 'lost') {
      return;
    }
    this.pawns.update(delta, this.land.visible, this.reducedMotion.matches);
    const slot = this.classicOrigin.slot;
    const from = frame?.from.seats[slot]?.state ?? this.state;
    const to = frame?.to.seats[slot]?.state ?? from;
    if (this.displayed !== from) {
      this.renderCombat(from);
      this.displayed = this.destination = from;
    }
    if (!frame || from === to) {
      return;
    }
    // Project the next poses once per tick. Fighters, shots and overlays all use
    // the same fraction, including when several network messages arrive together.
    if (this.destination !== to) {
      this.destination = to;
      for (const point of this.fighterFootPositions(to)) {
        const actor = this.actors.get(point.id);
        if (actor) {
          actor.to = point;
        }
      }
      for (const death of to.deaths ?? []) {
        const actor = this.actors.get(death.id);
        if (actor) {
          actor.to = this.project(death);
        }
      }
      for (const shot of to.projectiles) {
        const projectile = this.projectiles.get(shot.id);
        if (projectile) {
          projectile.to = this.projectShot(shot);
        }
      }
    }
    const t = frame.progress;
    for (const actor of this.actors.values()) {
      if (actor.to) {
        this.placeActor(
          actor,
          Phaser.Math.Linear(actor.from.x, actor.to.x, t),
          Phaser.Math.Linear(actor.from.y, actor.to.y, t),
        );
      }
    }
    for (const shot of this.projectiles.values()) {
      const { sprite, from, to } = shot;
      sprite.setPosition(Phaser.Math.Linear(from.x, to.x, t), Phaser.Math.Linear(from.y, to.y, t));
      if (from.rotation !== undefined && to.rotation !== undefined) {
        sprite.setRotation(Phaser.Math.Linear(from.rotation, to.rotation, t));
      }
    }
  }

  private projectShot(shot: Projectile, ground = this.project(shot)): ShotPose {
    const height = 12 + (shot.launchHeight - 12) * Math.max(0, 1 - shot.age * 2);
    return {
      x: ground.x,
      y: ground.y - height,
      rotation: shot.art === 'rock' ? shot.age * 10 : undefined,
    };
  }

  private placeActor(actor: Actor, x: number, y: number) {
    actor.sprite.setPosition(x, y);
    actor.bar.setPosition(x, y);
    actor.heal?.setPosition(x, y - 9);
    actor.healMark?.setPosition(x, y + actor.barY - 16);
    actor.burn?.badge.setPosition(x, y + actor.barY - 18);
  }

  private drawHolyImpact(point: Point, splash: number, reduced: boolean) {
    const ring = this.trackEffect(this.add.graphics().setPosition(point.x, point.y).setDepth(1001));
    const radius = splash ? splash * 64 : 14;
    ring
      .lineStyle(2, 0xffd26f, 0.9)
      .strokeEllipse(0, 0, radius * 2, radius)
      .lineStyle(1, 0xfff4bc, 0.9)
      .strokeEllipse(0, 0, radius * 1.65, radius * 0.825);
    this.polygon(
      ring,
      [
        [-7, 0],
        [0, -4],
        [7, 0],
        [0, 4],
      ],
      0xfff4bc,
      0.9,
    );
    ring.setScale(!reduced && splash ? 0.55 : 1);
    this.tweens.add({
      targets: ring,
      scale: reduced || splash ? 1 : 1.5,
      alpha: 0,
      duration: reduced ? 180 : 420,
      ease: 'Quad.easeOut',
      onComplete: () => ring.destroy(),
    });

    if (reduced) {
      return;
    }
    const ray = this.trackEffect(this.add.graphics().setPosition(point.x, point.y).setDepth(1002));
    this.polygon(
      ray,
      [
        [-9, -5],
        [-18, -60],
        [-9, -86],
        [0, -96],
        [9, -86],
        [18, -60],
        [9, -5],
      ],
      0xffbd56,
      0.28,
    );
    this.polygon(
      ray,
      [
        [-4, -5],
        [-7, -57],
        [0, -78],
        [7, -57],
        [4, -5],
      ],
      0xffe59b,
      0.58,
    );
    this.polygon(
      ray,
      [
        [-12, -15],
        [-3, -18],
        [0, -38],
        [3, -18],
        [12, -15],
        [3, -12],
        [0, 0],
        [-3, -12],
      ],
      0xfffbe0,
    );
    this.tweens.add({
      targets: ray,
      scaleX: 0.15,
      alpha: 0,
      duration: 250,
      ease: 'Quad.easeOut',
      onComplete: () => ray.destroy(),
    });
  }

  render(stagedSlots: number[] = [], spawnPawns = true) {
    if (!this.land) {
      return;
    }
    // Restarted runs reuse fighter IDs. Clear old actors before reconciling the new run.
    if (this.state.nextId < this.lastNextId) {
      this.reset();
    }
    this.lastNextId = this.state.nextId;
    const s = this.state;
    const reducedMotion = this.reducedMotion.matches;
    const defeated = s.phase === 'lost';
    const key = JSON.stringify([
      defeated,
      s.campaign,
      s.tiles,
      s.path,
      s.towers.map((t) => [
        t.id,
        t.x,
        t.y,
        t.kind,
        t.school,
        t.ranks,
        t.builder,
        !!t.constructionTicks,
      ]),
    ]);
    const landChanged = key !== this.landKey;
    if (landChanged) {
      const added =
        this.landKey && !defeated
          ? s.tiles.filter((tile) => !this.knownTiles.has(`${tile.x},${tile.y}`))
          : [];
      this.knownTiles = new Set(s.tiles.map((tile) => `${tile.x},${tile.y}`));
      this.landKey = key;
      this.drawLand();
      if (defeated) {
        this.clearBattlefield();
        this.clearSelection();
      }
      for (const tile of added) {
        const p = this.project(tile),
          color = rarityColors[discoveries[tile.kind].rarity];
        const ring = this.trackEffect(
          this.add.ellipse(p.x, p.y, 88, 44).setStrokeStyle(4, color).setDepth(1002),
        );
        this.tweens.add({
          targets: ring,
          scale: reducedMotion ? 1 : 2.2,
          alpha: 0,
          duration: reducedMotion ? 150 : 700,
          onComplete: () => ring.destroy(),
        });
      }
    }
    if (defeated) {
      return;
    }
    const pawnLayoutKey = JSON.stringify([spawnPawns, stagedSlots]);
    if (landChanged || this.pawnLayoutKey !== pawnLayoutKey) {
      this.pawnLayoutKey = pawnLayoutKey;
      this.pawns.sync(s, stagedSlots, spawnPawns);
    }
    const selectionKey = s.phase === 'draft' ? `draft:${s.lives}` : s.phase;
    if (landChanged || selectionKey !== this.selectionKey) {
      this.selectionKey = selectionKey;
      this.drawSelection();
    }
  }

  private fighterFootPositions(s: State) {
    return spacedSprites(
      [...s.enemies, ...s.recruits].map((fighter) => ({
        ...this.project(position(fighter.progress, s)),
        id: fighter.id,
      })),
      32,
      12,
    );
  }

  private renderCombat(s: State) {
    const reducedMotion = this.reducedMotion.matches;
    // Snapshot cooldown is authoritative: advancing frames never advances combat.
    for (const tower of s.towers) {
      const sprite = this.catapults.get(tower.id);
      if (!sprite) {
        continue;
      }
      const faction =
        tower.builder === undefined ? this.faction : worldIslands[tower.builder].faction;
      const cooldown = effectiveStats(tower, s).cooldown;
      const duration = Math.min(1.1, cooldown);
      const elapsed = Math.max(0, cooldown - tower.cooldown);
      if (tower.cooldown > 0 && elapsed < duration && !reducedMotion) {
        const frame = Math.min(12, Math.floor((elapsed / duration) * 13));
        sprite.setTexture(
          factionArt(frame < 9 ? 'catapult-fire' : 'catapult-load', faction),
          frame < 9 ? frame : frame - 9,
        );
      } else {
        sprite.setTexture(factionArt('catapult', faction));
      }
    }
    const live = new Set<number>();
    const feet = new Map(this.fighterFootPositions(s).map((point) => [point.id, point]));
    const enemies = s.enemies.map((fighter) => ({ fighter, cell: position(fighter.progress, s) }));
    const recruits = s.recruits.map((fighter) => ({
      fighter,
      cell: position(fighter.progress, s),
    }));
    const pathEnd = pathFor(s).length - 1;
    for (const [fighters, opponents, ally] of [
      [enemies, recruits, false],
      [recruits, enemies, true],
    ] as const) {
      for (const { fighter: f, cell } of fighters) {
        live.add(f.id);
        const def = fighterDef(f),
          p = this.project(cell);
        const visual = unitSpritePresentation[f.kind];
        const bodyHeight = (visual.groundY - visual.topY) * visual.frameSize * visual.scale;
        const barY = -bodyHeight - 8;
        const faction = ally
          ? f.rescue
            ? worldIslands[f.rescue.from].faction
            : this.faction
          : f.captainSlot !== undefined
            ? worldIslands[f.captainSlot]?.faction
            : undefined;
        const art = faction ? factionArt(def.art, faction) : def.art;
        let actor = this.actors.get(f.id);
        if (!actor) {
          const sprite = this.add
            .sprite(p.x, p.y, art)
            .setOrigin(0.5, visual.groundY)
            .setScale(visual.scale)
            .setFlipX(ally !== this.mirrored);
          if (!reducedMotion) {
            sprite.play(art);
          }
          actor = { sprite, bar: this.add.graphics(), barY, from: p };
          this.actors.set(f.id, actor);
        }
        const target = opponents.find((opponent) => distance(opponent.cell, cell) <= def.range);
        const facing = this.project(
          target?.cell ??
            position(Math.max(0, Math.min(pathEnd, f.progress + (ally ? -0.1 : 0.1))), s),
        );
        if (Math.abs(facing.x - p.x) > 0.01) {
          actor.sprite.setFlipX(facing.x < p.x);
        }
        actor.sprite.setDepth(500 + p.y / 10);
        actor.heal?.setDepth(601 + p.y / 10);
        actor.healMark?.setDepth(705 + p.y / 10);
        actor.from = feet.get(f.id)!;
        actor.to = undefined;
        const casting = hasAbility(f, 'monk') && (f.ability?.cast ?? 0) > 0;
        if (casting && !actor.castObserved) {
          actor.castUntil = this.scene.time.now + recruitEffectPresentation.heal.castMilliseconds;
        }
        actor.castObserved = casting;
        const healing = casting || (actor.castUntil ?? 0) > this.scene.time.now;
        const animation = healing ? monkHealArt(faction ?? this.faction) : art;
        if (!reducedMotion) {
          actor.sprite.play(animation, true);
        } else {
          actor.sprite.anims.stop();
          actor.sprite.setTexture(animation, healing ? 5 : 0);
        }
        actor.sprite.clearTint();
        if ((f.freeze ?? 0) > 0) {
          actor.sprite.setTint(0x92eaff);
          actor.sprite.anims.pause();
        } else {
          if (f.chill) {
            actor.sprite.setTint(0xc4efff);
          }
          if (!reducedMotion) {
            actor.sprite.anims.resume();
          }
        }
        actor.bar
          .clear()
          .setDepth(600 + p.y / 10)
          .fillStyle(0x354b42)
          .fillRoundedRect(-16, barY, 32, 4, 2)
          .fillStyle(faction ? factions[faction].color : 0xe4a17f)
          .fillRect(-15, barY + 1, 30 * Math.max(0, f.health / f.maxHealth), 2);
        if (f.rescue) {
          this.polygon(
            actor.bar,
            [
              [-7, barY - 14],
              [7, barY - 14],
              [6, barY - 7],
              [0, barY - 3],
              [-6, barY - 7],
            ],
            0x23575b,
          );
          actor.bar
            .lineStyle(2, 0xb7ffe0)
            .lineBetween(-3, barY - 10, 3, barY - 10)
            .lineBetween(0, barY - 13, 0, barY - 7);
        }
        if (f.ability) {
          if (f.ability.shield > 0) {
            const shield = recruitEffectPresentation.shield;
            const fraction = Math.min(
              1,
              f.ability.shield / (f.maxHealth * recruitEffects.warrior.fraction),
            );
            const left = -shield.width / 2;
            const top = barY - 9;
            actor.bar
              .fillStyle(shield.background)
              .fillRoundedRect(left - 1, top - 1, shield.width + 2, shield.height + 2, 2)
              .fillStyle(shield.color)
              .fillRect(left, top, shield.width * fraction, shield.height)
              .fillStyle(shield.highlight)
              .fillRect(left, top, shield.width * fraction, 1);
          }
          if (hasAbility(f, 'king')) {
            actor.bar
              .lineStyle(1, 0xf4d276, 0.25)
              .strokeEllipse(0, 0, recruitEffects.king.range * 128, recruitEffects.king.range * 64);
          }
          if (royalGuard(s, f)) {
            actor.bar.lineStyle(2, 0xf4d276, 0.8).strokeEllipse(0, 0, 30, 14);
          }
          if (recruitSpeedMultiplier(f) > 1) {
            actor.bar
              .lineStyle(2, f.kind === 'berserker' ? 0xf18265 : 0xf4d276, 0.9)
              .lineBetween(-22, -7, -12, -7)
              .lineBetween(-25, -2, -15, -2);
          }
        }
        if (f.chill || (f.freeze ?? 0) > 0) {
          actor.bar
            .lineStyle((f.freeze ?? 0) > 0 ? 3 : 1, magicColors.frost, 0.9)
            .strokeEllipse(0, 1, 28, 12);
          actor.bar.lineBetween(20, -25, 20, -15).lineBetween(16, -20, 24, -20);
        }
        if (f.burn) {
          if (!actor.burn) {
            const backing = this.add
              .graphics()
              .fillStyle(0x35271f, 0.95)
              .fillRoundedRect(-20, -12, 40, 24, 6)
              .lineStyle(1, 0xd9964b, 0.9)
              .strokeRoundedRect(-20, -12, 40, 24, 6);
            const flame = this.add.image(-7, 0, 'magic/fire-icon').setDisplaySize(24, 24);
            const count = this.add
              .text(10, 0, '', {
                fontFamily: 'Fira',
                fontSize: '13px',
                fontStyle: 'bold',
                color: '#fff1cd',
                resolution: Math.max(2, window.devicePixelRatio),
              })
              .setOrigin(0.5);
            actor.burn = { badge: this.add.container(0, 0, [backing, flame, count]), count };
          }
          actor.burn.badge.setDepth(700 + p.y / 10).setVisible(true);
          actor.burn.count.setText(String(f.burn.stacks));
        } else {
          actor.burn?.badge.setVisible(false);
        }
        this.placeActor(actor, actor.from.x, actor.from.y);
      }
    }
    for (const [id, actor] of this.actors) {
      if (!live.has(id)) {
        const death = s.deaths?.find((event) => event.id === id);
        if (death) {
          this.animateDeath(actor.sprite, death);
        } else {
          actor.sprite.destroy();
        }
        this.removeActorOverlays(actor);
        this.actors.delete(id);
      }
    }
    const flying = new Set<number>();
    for (const projectile of s.projectiles) {
      flying.add(projectile.id);
      const ground = this.project(projectile);
      const point = this.projectShot(projectile, ground);
      const target = this.project(projectile.aim);
      const aim = { x: target.x, y: target.y - 12 };
      const { x, y } = point;
      let shot = this.projectiles.get(projectile.id);
      if (!shot) {
        const size = projectile.magic
          ? projectile.magic.overcharge
            ? 32
            : 24
          : projectile.art === 'rock'
            ? 22
            : 42;
        const sprite = this.add.image(x, y, projectile.art).setDepth(1000);
        if (projectile.art === holyBoltArt) {
          sprite.setDisplaySize(48, 24);
        } else {
          sprite.setDisplaySize(size, size);
        }
        shot = { sprite, from: point, to: aim };
        this.projectiles.set(projectile.id, shot);
      } else {
        // A shot removed in the next snapshot finishes at its last confirmed aim.
        // Surviving shots get the next in-flight pose in update().
        shot.from = point;
        shot.to = aim;
      }
      const sprite = shot.sprite.setPosition(x, y);
      // Arrows follow their projected travel heading. Launch elevation should not
      // pitch them sharply downward as the remaining target distance gets small.
      if (projectile.art === 'arrow') {
        if (Math.hypot(target.x - ground.x, target.y - ground.y) > 1) {
          sprite.setRotation(Math.atan2(target.y - ground.y, target.x - ground.x));
        }
      } else {
        sprite.setRotation(point.rotation ?? Math.atan2(aim.y - y, aim.x - x));
      }
    }
    for (const [id, { sprite }] of this.projectiles) {
      if (!flying.has(id)) {
        sprite.destroy();
        this.projectiles.delete(id);
      }
    }
    const events = s.recruitEvents ?? [];
    for (const event of events) {
      if (this.seenRecruitEvents.has(event.id)) {
        continue;
      }
      const p = this.project(event);
      const from = this.project(event.from ?? event);
      const style = recruitEffectPresentation;
      const color = event.kind === 'heal' ? style.heal.color : style.intercept.color;
      const flash = this.trackEffect(this.add.graphics().setDepth(1003).lineStyle(3, color, 0.9));
      if (event.kind === 'heal') {
        // The link makes the healing source legible; the cross follows the recipient.
        flash.lineBetween(from.x, from.y - 20, p.x, p.y - 20);
        const target = s.enemies.find((f) => f.id === event.target);
        const actor = target ? this.actors.get(target.id) : undefined;
        const faction =
          target?.captainSlot !== undefined
            ? worldIslands[target.captainSlot]?.faction
            : this.faction;
        if (actor) {
          actor.heal?.destroy();
          actor.healMark?.destroy();
          const key = monkHealEffectArt(faction ?? this.faction);
          const effect = this.add
            .sprite(p.x, p.y - 9, key, reducedMotion ? 5 : 0)
            .setDisplaySize(style.heal.size, style.heal.size)
            .setDepth(601 + p.y / 10);
          actor.heal = effect;
          const mark = this.add
            .graphics()
            .setPosition(p.x, p.y - 48)
            .setDepth(705 + p.y / 10);
          mark.fillStyle(0x203e30, 0.95).fillRoundedRect(-8, -8, 16, 16, 3);
          mark.fillStyle(color).fillRect(-2, -6, 4, 12).fillRect(-6, -2, 12, 4);
          actor.healMark = mark;
          this.tweens.add({
            targets: mark,
            alpha: 0,
            delay: style.heal.milliseconds - 250,
            duration: 250,
            onComplete: () => {
              if (actor.healMark === mark) {
                actor.healMark = undefined;
              }
              mark.destroy();
            },
          });
          const dispose = () => {
            if (actor.heal === effect) {
              actor.heal = undefined;
            }
            effect.destroy();
          };
          if (reducedMotion) {
            this.tweens.add({
              targets: effect,
              alpha: 0,
              delay: 700,
              duration: 400,
              onComplete: dispose,
            });
          } else {
            effect.play(key).once('animationcomplete', dispose);
            effect.anims.timeScale = 11 / ((14 * style.heal.milliseconds) / 1000);
          }
        }
      } else {
        // Lift the interception above the body so self-cover still has visible travel.
        const impactY = p.y - 38;
        const startY = from.y - 12;
        flash
          .lineBetween(p.x - 9, impactY - 9, p.x + 9, impactY + 9)
          .lineBetween(p.x + 9, impactY - 9, p.x - 9, impactY + 9)
          .strokeCircle(p.x, impactY, 12);
        flash.setVisible(reducedMotion);
        if (!reducedMotion) {
          const trail = this.trackEffect(
            this.add
              .graphics()
              .setDepth(1003)
              .lineStyle(2, color, 0.65)
              .lineBetween(from.x, startY, p.x, impactY),
          );
          this.tweens.add({
            targets: trail,
            alpha: 0,
            duration: style.intercept.flashMilliseconds,
            onComplete: () => trail.destroy(),
          });
          const arrow = this.trackEffect(
            this.add
              .image(from.x, startY, 'arrow')
              .setDisplaySize(style.intercept.arrowWidth, style.intercept.arrowWidth / 2)
              .setRotation(Math.atan2(impactY - startY, p.x - from.x))
              .setDepth(1004),
          );
          this.tweens.add({
            targets: arrow,
            x: p.x,
            y: impactY,
            duration: style.intercept.flightMilliseconds,
            onComplete: () => {
              arrow.destroy();
              flash.setVisible(true);
            },
          });
        }
      }
      this.tweens.add({
        targets: flash,
        alpha: 0,
        delay:
          event.kind === 'intercept' && !reducedMotion ? style.intercept.flightMilliseconds : 0,
        duration:
          event.kind === 'heal' ? style.heal.milliseconds : style.intercept.flashMilliseconds,
        onComplete: () => flash.destroy(),
      });
    }
    this.seenRecruitEvents = new Set(events.map((e) => e.id));
    if (s.impacts !== this.lastImpacts) {
      this.lastImpacts = s.impacts;
      for (const impact of s.impacts) {
        const point = this.project(impact);
        if (impact.holy) {
          this.drawHolyImpact(point, impact.splash, reducedMotion);
          continue;
        }
        if (impact.from) {
          const start = this.project(impact.from),
            dx = point.x - start.x,
            dy = point.y - start.y;
          const arc = this.trackEffect(this.add.graphics().setDepth(1002));
          arc
            .lineStyle(impact.capstone ? 4 : 2, magicColors.lightning, 0.95)
            .strokePoints([
              new Phaser.Math.Vector2(start.x, start.y - 12),
              new Phaser.Math.Vector2(start.x + dx * 0.35 - 4, start.y + dy * 0.35 - 16),
              new Phaser.Math.Vector2(start.x + dx * 0.65 + 4, start.y + dy * 0.65 - 8),
              new Phaser.Math.Vector2(point.x, point.y - 12),
            ]);
          this.tweens.add({
            targets: arc,
            alpha: 0,
            duration: reducedMotion ? 80 : 240,
            onComplete: () => arc.destroy(),
          });
        }
        const flash = this.trackEffect(
          this.add
            .circle(
              point.x,
              point.y - 10,
              impact.splash ? 12 : impact.capstone ? 10 : 5,
              impact.school ? magicColors[impact.school] : impact.ally ? 0xffe6a2 : 0xe4a086,
              0.8,
            )
            .setDepth(1001),
        );
        this.tweens.add({
          targets: flash,
          scale: reducedMotion ? 1 : impact.splash ? 2.3 : impact.capstone ? 2 : 1.5,
          alpha: 0,
          duration: 200,
          onComplete: () => flash.destroy(),
        });
      }
    }
  }
}
