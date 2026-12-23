import { activeCaptain, readyToStart, canDefend, rescueOptions } from '../shared/game/teams';
import { worldIslands } from '../shared/config/world';
import { neutralWaveHealth, recruitDepartureWave } from '../shared/game/unit-balance';
import { combatSpeed } from '../shared/game/speed';
import { MobileLayout, compactLayout } from './mobile-layout';
import { t, th, escapeHtml } from './i18n';
import { wavesFor, unitDef, towers } from './i18n/content';
import { WorldUI } from './world-ui';
import { balance } from '../shared/config';
import { income, sameCell } from '../shared/game/rules';
import type { Point } from '../shared/game/model';
import type { GameStore } from './store';
import type { IslandScene } from './IslandScene';
import type { GameplayTutorial } from './gameplay-tutorial';
import {
  buildCards,
  setActionCardAvailability,
  draftCards,
  towerPanel,
  catalogContent,
  catalogMenu,
  catalogSections,
  combatTypes,
  icon,
  avatar,
  stat,
} from './views';

const element = (id: string) => document.getElementById(id)!;
const button = (id: string) => element(id) as HTMLButtonElement;
const dockTabs = ['draft', 'build', 'send'] as const;

/** DOM controls issue commands; every displayed number comes from the current snapshot. */
export class UI {
  private mobile = new MobileLayout();
  private selected?: Point;
  private selectedLane?: number;
  private get land() {
    return this.selectedLane === undefined
      ? this.store.state
      : (this.store.world?.seats[this.selectedLane]?.state ?? this.store.state);
  }
  private draftKind?: string;
  private buildKind?: string;
  private tab: (typeof dockTabs)[number] = 'build';
  private draftAvailable = false;
  private worldUI: WorldUI;
  private signature = '';
  private database?: string;

  constructor(
    private store: GameStore,
    private scene: IslandScene,
    private tutorial: GameplayTutorial,
  ) {
    element('resources').innerHTML = `
      <span title="${th('hud.health')}">${icon('health')}<b></b><small>/${balance.keepHealth}</small></span>
      <span title="${th('hud.gold')}">${icon('gold')}<b></b></span>
      <span title="${th('hud.meat')}">${icon('meat')}<b></b></span>
    `;
    this.worldUI = new WorldUI(store, scene, () => {
      this.mobile.setActions(true);
      this.selectTab('send');
    });
    for (const tab of dockTabs) {
      button(`tab-${tab}`).onclick = () => this.selectTab(tab);
    }
    element('dock-tablist').onkeydown = (event) => {
      if (event.altKey || event.ctrlKey || event.metaKey) {
        return;
      }
      const available = dockTabs.map((tab) => button(`tab-${tab}`)).filter((tab) => !tab.hidden);
      const current = available.findIndex((tab) => tab === event.target);
      let next: HTMLButtonElement;
      switch (event.key) {
        case 'ArrowLeft':
          next = available[(current + available.length - 1) % available.length];
          break;
        case 'ArrowRight':
          next = available[(current + 1) % available.length];
          break;
        case 'Home':
          next = available[0];
          break;
        case 'End':
          next = available[available.length - 1];
          break;
        default:
          return;
      }
      event.preventDefault();
      if (next.getAttribute('aria-selected') !== 'true') {
        next.click();
      }
      next.focus();
    };
    scene.onSelect = (point, lane) => this.selectCell(point, lane);
    store.subscribe(() => this.render());
    const start = button('start');
    const speedTooltip = element('speed-tooltip');
    const showSpeedTooltip = () => speedTooltip.removeAttribute('data-dismissed');
    start.addEventListener('pointerenter', showSpeedTooltip);
    start.addEventListener('focus', showSpeedTooltip);
    start.onclick = () => {
      if (start.hasAttribute('data-add-opponent') || start.hasAttribute('data-arrange')) {
        button(store.world?.teams ? 'capacity-open' : 'add-com').click();
        return;
      }
      if (store.world?.round) {
        if (store.world.round.phase === 'combat') {
          const speed = combatSpeed(store.world);
          if (speed.available && store.ownSlot !== null) {
            void store.send({
              type: 'speed-vote',
              count: speed.voters.includes(store.ownSlot) ? 0 : 1,
            });
          }
          return;
        }
        void store.send({ type: 'begin' });
        return;
      }
      const ended = ['won', 'lost'].includes(store.state.phase);
      void store.send({ type: ended ? 'restart' : 'start' });
    };
    element('build-tray').onclick = (event) => {
      const target = this.clickedButton(event);
      if (target?.dataset.build && target.getAttribute('aria-disabled') !== 'true') {
        this.buildKind = target.dataset.build;
        if (compactLayout.matches) {
          this.mobile.setActions(false);
          if (event.detail === 0) {
            button('dock-toggle').focus();
          }
        }
        this.closeSelection();
      }
    };
    element('selection').onclick = (event) => {
      const target = this.clickedButton(event);
      const tower = this.land.towers.find(
        (tower) => this.selected && sameCell(tower, this.selected),
      );
      if (!target || !tower || (tower.builder !== undefined && tower.builder !== store.ownSlot)) {
        return;
      }
      if (target.dataset.node) {
        void store.send({
          type: 'upgrade',
          target: this.selectedLane,
          tower: tower.id,
          node: target.dataset.node,
        });
      }
      if (target.dataset.sell) {
        void store.send({ type: 'sell', target: this.selectedLane, tower: tower.id });
      }
    };
    element('draft-cards').onclick = (event) => {
      const target = this.clickedButton(event);
      if (target?.dataset.tile) {
        this.selectedLane = undefined;
        this.selected = undefined;
        this.scene.clearSelection();
        this.draftKind = target.dataset.tile;
        if (compactLayout.matches) {
          this.mobile.setActions(false);
        }
        if (this.store.world?.teams && this.store.ownSlot !== null) {
          this.scene.focusIsland(this.store.ownSlot);
        }
        this.render(true);
      }
    };
    button('selection-close').onclick = () => this.closeSelection();
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        speedTooltip.setAttribute('data-dismissed', '');
        this.buildKind = undefined;
        this.draftKind = undefined;
        this.closeSelection();
      }
    });
    this.setupCatalog();
    // Dismiss before Phaser handles the next selection, so clicking another tower
    // can open its panel without that same interaction immediately closing it.
    document.addEventListener('pointerdown', (event) => {
      const panel = element('selection-panel');
      if (!panel.hidden && event.target instanceof Node && !panel.contains(event.target)) {
        this.closeSelection();
      }
    });
    this.render(true);
  }

  private setupCatalog() {
    const dialog = element('catalog') as HTMLDialogElement;
    const body = element('catalog-body');
    const title = element('catalog-title');
    const menu = element('catalog-menu');
    const content = element('catalog-content');
    const back = button('catalog-back');
    let returnFocus: HTMLButtonElement | undefined;

    element('catalog-sections').innerHTML = catalogMenu();
    for (const section of catalogSections) {
      const choice = button(`catalog-${section}`);
      choice.onclick = () => {
        const world = this.store.world;
        const seat = world?.seats.find((seat) => seat.slot === this.store.ownSlot);
        const wave = world?.round && seat ? recruitDepartureWave(world, seat) : 1;
        returnFocus = choice;
        title.textContent = t(`catalog.${section}`);
        content.innerHTML = catalogContent(
          section,
          this.store.state.campaign,
          wave,
          !!(this.store.state.path || world?.round),
          world && { faction: this.store.faction, squads: rescueOptions(world) },
        );
        menu.hidden = true;
        content.hidden = false;
        back.hidden = false;
        body.scrollTop = 0;
        title.focus({ preventScroll: true });
      };
    }
    const showMenu = () => {
      title.textContent = t('catalog.title');
      content.hidden = true;
      content.replaceChildren();
      menu.hidden = false;
      back.hidden = true;
      body.scrollTop = 0;
    };
    back.onclick = () => {
      showMenu();
      returnFocus?.focus();
    };
    button('catalog-open').onclick = () => {
      showMenu();
      button('catalog-teams').hidden = !this.store.world?.supportsTeams;
      dialog.showModal();
      button(`catalog-${catalogSections[0]}`).focus({ preventScroll: true });
    };
    button('catalog-close').onclick = () => dialog.close();
    const outsideDialog = (event: MouseEvent) => {
      const bounds = dialog.getBoundingClientRect();
      return (
        event.clientX < bounds.left ||
        event.clientX > bounds.right ||
        event.clientY < bounds.top ||
        event.clientY > bounds.bottom
      );
    };
    let backdropPress = false;
    dialog.addEventListener('pointerdown', (event) => {
      backdropPress = event.target === dialog && outsideDialog(event);
    });
    dialog.addEventListener('click', (event) => {
      if (backdropPress && event.target === dialog && outsideDialog(event)) {
        dialog.close();
      }
      backdropPress = false;
    });
  }

  private clickedButton(event: MouseEvent) {
    return (event.target as HTMLElement).closest<HTMLButtonElement>('button');
  }

  private selectTab(tab: (typeof dockTabs)[number]) {
    if (this.tab === tab) {
      return;
    }
    this.tab = tab;
    this.buildKind = undefined;
    this.draftKind = undefined;
    this.closeSelection();
  }

  private closeSelection() {
    this.selectedLane = undefined;
    this.selected = undefined;
    this.scene.clearSelection();
    this.render(true);
  }

  private selectCell(point: Point, lane: number) {
    const confirmed = this.selectedLane === lane && this.selected && sameCell(this.selected, point);
    this.selected = point;
    this.selectedLane = lane;
    const state = this.land;
    const tower = state.towers.find((tower) => sameCell(tower, point));
    if (tower) {
      this.buildKind = undefined;
    } else if (lane === this.store.ownSlot && state.phase === 'draft' && this.draftKind) {
      this.scene.previewCell(point);
      if (confirmed) {
        void this.store.send({ type: 'expand', kind: this.draftKind, ...point });
      }
    } else if (this.buildKind) {
      void this.store.send({ type: 'build', kind: this.buildKind, target: lane, ...point });
    }
    this.render(true);
  }

  render(force = false) {
    if (this.database !== this.store.destination?.database) {
      this.database = this.store.destination?.database;
      this.selectedLane = undefined;
      this.selected = undefined;
      this.draftKind = undefined;
      this.buildKind = undefined;
      this.signature = '';
      this.tab = 'build';
      this.draftAvailable = false;
    }
    const state = this.store.state;
    const { world, ownSlot } = this.store;
    const displaced =
      state.phase === 'lost' &&
      !!world?.teams &&
      ownSlot !== null &&
      activeCaptain(world, world.seats[ownSlot]);
    const defeated = state.phase === 'lost' && !displaced;
    if (
      this.selectedLane !== undefined &&
      world &&
      ownSlot !== null &&
      !canDefend(world, ownSlot, this.selectedLane)
    ) {
      this.selectedLane = undefined;
      this.selected = undefined;
      this.scene.clearSelection();
    }
    const round = this.store.world?.round;
    const inactive = round?.phase === 'lobby' || round?.phase === 'finished';
    const ended = state.phase === 'won' || defeated;
    const speed = this.store.world ? combatSpeed(this.store.world) : undefined;
    if (ended || inactive) {
      this.selectedLane = undefined;
      this.selected = undefined;
      this.buildKind = undefined;
      this.draftKind = undefined;
    }
    const draftAvailable = state.phase === 'draft' && (!round || round.phase === 'draft');
    if (draftAvailable && !this.draftAvailable && !this.buildKind) {
      this.tab = 'draft';
      if (compactLayout.matches && this.store.ready && this.store.ownSlot !== null) {
        this.mobile.setActions(true);
      }
    } else if (!draftAvailable && this.tab === 'draft') {
      this.tab = 'build';
      this.draftKind = undefined;
    }
    this.draftAvailable = draftAvailable;
    element('connection').textContent = this.store.status;
    const notice = element('notice');
    const message = this.store.error || (displaced && !inactive ? t('team.displaced') : '');
    if (notice.textContent !== message) {
      notice.textContent = message;
      notice.toggleAttribute('data-displaced', !this.store.error && displaced && !inactive);
    }
    // Combat positions change at 10 Hz, but controls only redraw when their inputs change.
    const signature = JSON.stringify([
      speed && [
        speed.multiplier,
        Math.ceil(speed.remaining - 0.000001),
        speed.voters,
        speed.eligible,
      ],
      state.campaign,
      state.phase,
      state.wave,
      state.lives,
      state.gold,
      state.meat,
      this.land.towers.map((tower) => [tower.id, tower.builder, tower.ranks]),
      this.selectedLane,
      world?.teams,
      state.tiles,
      this.selected,
      this.draftKind,
      this.buildKind,
      this.tab,
      this.store.ownSlot,
      this.store.ready,
      this.store.pending,
      this.store.world?.round && [
        this.store.world.round.phase,
        Math.ceil(this.store.world.round.remaining),
      ],
      this.store.world?.seats.map((s) => s.owner),
    ]);
    if (!force && signature === this.signature) {
      if (world?.teams) {
        this.worldUI.render();
      }
      return;
    }
    this.signature = signature;
    const counts = [state.lives, state.gold, state.meat];
    element('resources')
      .querySelectorAll('b')
      .forEach((value, i) => {
        const text = String(counts[i]);
        if (value.textContent !== text) {
          value.textContent = text;
        }
      });
    const locked =
      !this.store.ready || this.store.pending || (this.store.online && this.store.ownSlot === null);
    const towersLocked = locked || inactive || ended;
    const waves = wavesFor(state.campaign);
    const waveIndex = Math.min(state.wave, waves.length - 1);
    const wave = waves[waveIndex];
    element('wave-number').textContent = defeated
      ? t('world.defeated')
      : t('wave.number', { number: waveIndex + 1, total: waves.length });
    element('wave-title').textContent =
      state.phase === 'won' ? t('wave.defended') : defeated ? t('wave.destroyed') : wave.name;
    const roster = element('wave-units');
    const rosterKey = `${state.campaign}:${waveIndex}:${defeated}`;
    if (roster.dataset.wave !== rosterKey) {
      roster.dataset.wave = rosterKey;
      roster.innerHTML = (defeated ? [] : wave.groups)
        .map((group) => {
          const unit = unitDef(group.unit);
          return `
        <div class="wave-unit">${avatar(unit)}
          <span><b>${group.count} × ${escapeHtml(unit.name)}</b><small class="wave-stat-row">${stat('health', `${neutralWaveHealth(unit.id, wave.healthMultiplier, waveIndex)} HP`)} ${stat('leak', `${unit.leak} DMG`)} ${combatTypes({ defenseType: unit.defenseType })}</small></span>
        </div>
      `;
        })
        .join('');
    }
    const start = button('start');
    const seats = this.store.world?.seats.filter((seat) => seat.owner) ?? [];
    const host = seats[0]?.slot === this.store.ownSlot;
    const needsOpponent = round?.phase === 'lobby' && host && !!world && !readyToStart(world);
    const speedControl = round?.phase === 'combat' && !!speed && !defeated;
    const speedTooltip = element('speed-tooltip');
    speedTooltip.hidden = !speedControl;
    const speedHint = t(world?.teams ? 'team.speed' : 'speed.help');
    if (speedTooltip.textContent !== speedHint) {
      speedTooltip.textContent = speedHint;
    }
    start.classList.toggle('primary', !speedControl);
    start.removeAttribute('aria-pressed');
    start.toggleAttribute('data-add-opponent', needsOpponent && !world?.teams);
    start.toggleAttribute('data-arrange', needsOpponent && !!world?.teams);
    start.toggleAttribute('data-speed-control', speedControl);
    if (speedControl) {
      start.setAttribute('aria-describedby', speedTooltip.id);
    } else {
      start.removeAttribute('aria-describedby');
      speedTooltip.removeAttribute('data-dismissed');
    }
    start.disabled = locked || !['prepare', 'won', 'lost'].includes(state.phase);
    start.textContent = ended
      ? t('wave.restart')
      : state.phase === 'combat'
        ? t('wave.defending')
        : state.phase === 'draft'
          ? t('wave.placeTile')
          : t('wave.manual');

    if (round) {
      const label =
        round.phase === 'lobby'
          ? t('match.lobby', { count: seats.length, capacity: this.store.world!.seats.length })
          : round.phase === 'finished'
            ? t('match.finished')
            : round.phase === 'combat'
              ? t('match.combat')
              : round.phase === 'draft'
                ? t('match.draft', { seconds: Math.ceil(round.remaining) })
                : t('match.waveStarting');
      start.textContent =
        round.phase === 'lobby' && host
          ? t(needsOpponent ? (world?.teams ? 'team.arrange' : 'match.addOpponent') : 'match.begin')
          : label;
      start.disabled = locked || round.phase !== 'lobby' || !host;
      if (defeated && round.phase !== 'finished') {
        start.textContent = t('session.spectating');
        start.disabled = true;
      } else if (round.phase === 'combat' && speed) {
        const voted = speed.voters.includes(this.store.ownSlot ?? -1);
        const values = {
          speed: Number(speed.multiplier.toFixed(2)),
          votes: speed.voters.length,
          players: speed.eligible,
          seconds: Math.max(0, Math.ceil(speed.remaining - 0.000001)),
        };
        start.textContent = t(
          !speed.available ? 'speed.wait' : voted ? 'speed.voted' : 'speed.vote',
          values,
        );
        start.disabled = locked || !speed.available;
        start.setAttribute('aria-pressed', String(voted));
      }
    }

    const tower = this.land.towers.find((tower) => this.selected && sameCell(tower, this.selected));
    const panel = element('selection-panel');
    const selection = element('selection');
    const towerId = tower ? `${this.selectedLane}:${tower.id}` : '';
    const scrollTop = selection.dataset.tower === towerId ? panel.scrollTop : 0;
    panel.hidden = !tower;
    const towerHelpOpen = selection.querySelector<HTMLDetailsElement>('.stat-help')?.open;
    const owner = tower?.builder;
    const inspectOnly = owner !== undefined && owner !== ownSlot;
    const builder =
      owner !== undefined && world
        ? `<p class="tower-builder">${th('team.builder', { name: world.seats[owner].name ?? owner + 1 })}</p>`
        : '';
    selection.innerHTML = tower
      ? builder +
        towerPanel(
          this.land === state ? state : { ...this.land, gold: state.gold },
          tower,
          towersLocked || inspectOnly,
          owner !== undefined ? worldIslands[owner].faction : this.store.faction,
        )
      : '';
    selection.dataset.tower = towerId;
    const towerHelp = selection.querySelector<HTMLDetailsElement>('.stat-help');
    if (towerHelp && towerHelpOpen) {
      towerHelp.open = true;
    }
    panel.scrollTop = scrollTop;
    button('tab-draft').hidden = !draftAvailable;
    element('draft').hidden = this.tab !== 'draft';
    element('action-dock').hidden = ended;
    this.scene.setDraft(this.draftKind);
    element('draft-cards').innerHTML = draftCards(state, this.draftKind, locked || !draftAvailable);
    this.renderBuildTray(towersLocked);
    element('send-tray').hidden = this.tab !== 'send';
    this.worldUI.render();
    for (const tab of dockTabs) {
      const control = button(`tab-${tab}`);
      const selected = this.tab === tab;
      control.setAttribute('aria-selected', String(selected));
      control.tabIndex = selected ? 0 : -1;
    }
    const earned = displaced ? { gold: balance.waveGold, meat: balance.waveMeat } : income(state);
    const incomeKey = `${earned.gold}:${earned.meat}`;
    if (element('income').dataset.amount !== incomeKey) {
      element('income').dataset.amount = incomeKey;
      element('income').innerHTML =
        `${icon('gold')}+${earned.gold} ${icon('meat')}+${earned.meat} / ${th('ui.wave')}`;
      element('income').title = t('hud.income', { gold: earned.gold, meat: earned.meat });
      element('income').setAttribute(
        'aria-label',
        t('hud.income', { gold: earned.gold, meat: earned.meat }),
      );
    }
    this.tutorial.updateControls({
      draftSelected: !!this.draftKind,
      buildSelected: !!this.buildKind,
      towerSelected: !!tower,
      sendOpen: this.tab === 'send',
    });
  }

  private renderBuildTray(locked: boolean) {
    const tray = element('build-tray');
    const { faction, state, pending } = this.store;
    tray.hidden = this.tab !== 'build';
    // Keep card nodes stable through resource updates and countdown ticks.
    if (tray.dataset.faction !== faction) {
      tray.dataset.faction = faction;
      tray.innerHTML = buildCards(faction);
    }
    const lockReason = locked ? t(pending ? 'connection.wait' : 'action.unavailable') : '';
    for (const tower of towers) {
      const card = tray.querySelector<HTMLButtonElement>(`[data-build="${tower.id}"]`)!;
      const selected = this.buildKind === tower.id;
      card.classList.toggle('chosen', selected);
      card.setAttribute('aria-pressed', String(selected));
      const costReason = state.gold < tower.cost ? t('upgrade.needGold', { gold: tower.cost }) : '';
      setActionCardAvailability(card, tower.description, lockReason, costReason);
    }
  }
}
