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
  combatTypes,
  icon,
  avatar,
  stat,
} from './views';

const element = (id: string) => document.getElementById(id)!;
const button = (id: string) => element(id) as HTMLButtonElement;

/** DOM controls issue commands; every displayed number comes from the current snapshot. */
export class UI {
  private mobile = new MobileLayout();
  private selected?: Point;
  private draftKind?: string;
  private buildKind?: string;
  private tab: 'build' | 'send' = 'build';
  private worldUI: WorldUI;
  private signature = '';
  private database?: string;

  constructor(
    private store: GameStore,
    private scene: IslandScene,
    private tutorial: GameplayTutorial,
  ) {
    this.worldUI = new WorldUI(store, scene, () => {
      this.tab = 'send';
      this.buildKind = undefined;
      this.mobile.setActions(true);
      this.closeSelection();
    });
    const buildTab = button('tab-build');
    const recruitTab = button('tab-send');
    buildTab.onclick = () => {
      this.tab = 'build';
      this.render(true);
    };
    recruitTab.onclick = () => {
      this.tab = 'send';
      this.buildKind = undefined;
      this.closeSelection();
    };
    element('dock-tablist').onkeydown = (event) => {
      if (event.altKey || event.ctrlKey || event.metaKey) {
        return;
      }
      let next: HTMLButtonElement;
      switch (event.key) {
        case 'ArrowLeft':
        case 'ArrowRight':
          next = event.target === buildTab ? recruitTab : buildTab;
          break;
        case 'Home':
          next = buildTab;
          break;
        case 'End':
          next = recruitTab;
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
    scene.onSelect = (point) => this.selectCell(point);
    store.subscribe(() => this.render());
    button('start').onclick = () => {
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
      const tower = store.state.towers.find(
        (tower) => this.selected && sameCell(tower, this.selected),
      );
      if (!target || !tower) {
        return;
      }
      if (target.dataset.node) {
        void store.send({ type: 'upgrade', tower: tower.id, node: target.dataset.node });
      }
      if (target.dataset.sell) {
        void store.send({ type: 'sell', tower: tower.id });
      }
    };
    element('draft-cards').onclick = (event) => {
      const target = this.clickedButton(event);
      if (target?.dataset.tile) {
        this.selected = undefined;
        this.scene.clearSelection();
        this.draftKind = target.dataset.tile;
        if (compactLayout.matches) {
          this.mobile.setActions(false);
        }
        this.render(true);
      }
    };
    button('selection-close').onclick = () => this.closeSelection();
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        this.buildKind = undefined;
        this.draftKind = undefined;
        this.closeSelection();
      }
    });
    const dialog = element('catalog') as HTMLDialogElement;
    button('catalog-open').onclick = () => {
      const seat = store.world?.seats.find((seat) => seat.slot === store.ownSlot);
      const wave = store.world?.round && seat ? recruitDepartureWave(store.world, seat) : 1;
      element('catalog-content').innerHTML = catalogContent(store.state.campaign, wave);
      dialog.showModal();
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
    // Dismiss before Phaser handles the next selection, so clicking another tower
    // can open its panel without that same interaction immediately closing it.
    document.addEventListener('pointerdown', (event) => {
      const panel = element('selection-panel');
      if (!panel.hidden && event.target instanceof Node && !panel.contains(event.target)) {
        this.closeSelection();
      }
    });
    element('catalog-content').innerHTML = catalogContent();
    this.render(true);
  }

  private clickedButton(event: MouseEvent) {
    return (event.target as HTMLElement).closest<HTMLButtonElement>('button');
  }

  private closeSelection() {
    this.selected = undefined;
    this.scene.clearSelection();
    this.render(true);
  }

  private selectCell(point: Point) {
    const confirmed = this.selected && sameCell(this.selected, point);
    this.selected = point;
    const state = this.store.state;
    const tower = state.towers.find((tower) => sameCell(tower, point));
    if (tower) {
      this.buildKind = undefined;
    } else if (state.phase === 'draft' && this.draftKind) {
      this.scene.previewCell(point);
      if (confirmed) {
        void this.store.send({ type: 'expand', kind: this.draftKind, ...point });
      }
    } else if (this.buildKind) {
      void this.store.send({ type: 'build', kind: this.buildKind, ...point });
    }
    this.render(true);
  }

  render(force = false) {
    if (this.database !== this.store.destination?.database) {
      this.database = this.store.destination?.database;
      this.selected = undefined;
      this.draftKind = undefined;
      this.buildKind = undefined;
      this.signature = '';
      this.tab = 'build';
    }
    const state = this.store.state;
    const defeated = state.phase === 'lost';
    const round = this.store.world?.round;
    const speed = this.store.world ? combatSpeed(this.store.world) : undefined;
    if (defeated) {
      this.selected = undefined;
      this.buildKind = undefined;
      this.draftKind = undefined;
    }
    document.body.classList.toggle('placement-active', !!(this.buildKind || this.draftKind));
    element('connection').textContent = this.store.status;
    element('notice').textContent = this.store.error;
    element('resources').innerHTML = `
      <span title="${th('hud.health')}">${icon('health')}<b>${state.lives}</b><small>/${balance.keepHealth}</small></span>
      <span title="${th('hud.gold')}">${icon('gold')}<b>${state.gold}</b></span>
      <span title="${th('hud.meat')}">${icon('meat')}<b>${state.meat}</b></span>
    `;
    element('army-count').textContent =
      state.phase === 'combat'
        ? t('hud.armies', {
            invaders: t('count.invaders', { count: state.enemies.length }),
            defenders: t('count.defenders', { count: state.recruits.length }),
          })
        : t('count.defenderCapacity', {
            count: state.recruits.length,
            capacity: balance.maxRecruits,
          });

    element('army-count').hidden =
      defeated || (state.enemies.length === 0 && state.recruits.length === 0);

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
      state.gold,
      state.meat,
      state.recruits.length,
      state.towers.map((tower) => [tower.id, tower.ranks]),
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
      return;
    }
    this.signature = signature;
    const locked =
      !this.store.ready || this.store.pending || (this.store.online && this.store.ownSlot === null);
    const ended = state.phase === 'won' || defeated;
    const waves = wavesFor(state.campaign);
    const waveIndex = Math.min(state.wave, waves.length - 1);
    const wave = waves[waveIndex];
    element('wave-number').textContent = defeated
      ? t('world.defeated')
      : t('wave.number', { number: waveIndex + 1, total: waves.length });
    element('phase').textContent = t(`phase.${state.phase}`);
    element('wave-title').textContent =
      state.phase === 'won' ? t('wave.defended') : defeated ? t('wave.destroyed') : wave.name;
    element('wave-units').innerHTML = (defeated ? [] : wave.groups)
      .map((group) => {
        const unit = unitDef(group.unit);
        return `
        <div class="wave-unit">${avatar(unit)}
          <span><b>${group.count} × ${escapeHtml(unit.name)}</b><small class="wave-stat-row">${stat('health', `${neutralWaveHealth(unit.id, wave.healthMultiplier, waveIndex, state.campaign)} HP`)} ${stat('leak', `${unit.leak} DMG`)} ${combatTypes({ defenseType: unit.defenseType })}</small></span>
        </div>
      `;
      })
      .join('');
    const start = button('start');
    start.removeAttribute('aria-pressed');
    start.removeAttribute('title');
    start.toggleAttribute('data-speed-control', round?.phase === 'combat' && !!speed && !defeated);
    start.disabled = locked || !['prepare', 'won', 'lost'].includes(state.phase);
    start.textContent = ended
      ? t('wave.restart')
      : state.phase === 'combat'
        ? t('wave.defending')
        : state.phase === 'draft'
          ? t('wave.placeTile')
          : this.store.world && !this.store.world.round
            ? t('wave.manual')
            : t('wave.start', {
                seconds: Math.ceil(state.preparationRemaining ?? balance.wavePreparationSeconds),
              });

    if (round) {
      const seats = this.store.world!.seats.filter((s) => s.owner);
      const host = seats[0]?.slot === this.store.ownSlot;
      const label =
        round.phase === 'lobby'
          ? t('match.lobby', { count: seats.length, capacity: this.store.world!.seats.length })
          : round.phase === 'finished'
            ? t('match.finished')
            : round.phase === 'combat'
              ? t('match.combat')
              : t(round.phase === 'draft' ? 'match.draft' : 'match.prepare', {
                  seconds: Math.ceil(round.remaining),
                });
      element('phase').textContent = label;
      start.textContent = round.phase === 'lobby' && host ? t('match.begin') : label;
      start.disabled = locked || round.phase !== 'lobby' || !host || seats.length < 2;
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
        element('phase').textContent = `${label} · ${values.speed}×`;
        start.textContent = t(
          !speed.available ? 'speed.wait' : voted ? 'speed.voted' : 'speed.vote',
          values,
        );
        start.disabled = locked || !speed.available;
        start.setAttribute('aria-pressed', String(voted));
        start.title = t('speed.help', values);
      }
    }

    const hints = {
      prepare: this.buildKind ? t('hint.placeTower') : t('hint.chooseTower'),
      combat: t('hint.combat'),
      draft: this.draftKind ? t('hint.placeTile') : t('hint.chooseTile'),
      won: t('hint.won'),
      lost: t('hint.lost'),
    };
    element('instruction').textContent =
      state.path && state.phase === 'draft'
        ? t(this.draftKind ? 'draft.chooseDirection' : 'draft.chooseDiscovery')
        : this.tab === 'send' && state.phase !== 'draft'
          ? t('hint.send')
          : hints[state.phase];
    if (round?.phase === 'lobby') {
      element('instruction').textContent = t('match.lobbyHint');
    } else if (round?.phase === 'finished') {
      element('instruction').textContent = t('match.finishedHint');
    } else if (round && defeated) {
      element('instruction').textContent = t('result.eliminated');
    }
    const tower = state.towers.find((tower) => this.selected && sameCell(tower, this.selected));
    const panel = element('selection-panel');
    const selection = element('selection');
    const towerId = tower ? String(tower.id) : '';
    const scrollTop = selection.dataset.tower === towerId ? panel.scrollTop : 0;
    panel.hidden = !tower || state.phase === 'draft';
    const towerHelpOpen = selection.querySelector<HTMLDetailsElement>('.stat-help')?.open;
    selection.innerHTML = tower
      ? towerPanel(
          state,
          tower,
          locked || (!!round && round.phase !== 'prepare'),
          this.store.faction,
        )
      : '';
    selection.dataset.tower = towerId;
    const towerHelp = selection.querySelector<HTMLDetailsElement>('.stat-help');
    if (towerHelp && towerHelpOpen) {
      towerHelp.open = true;
    }
    panel.scrollTop = scrollTop;
    element('draft').hidden = state.phase !== 'draft';
    element('action-dock').hidden = state.phase === 'draft' || ended;
    if (state.phase !== 'draft') {
      this.draftKind = undefined;
    }
    this.scene.setDraft(this.draftKind);
    element('draft-cards').innerHTML = draftCards(
      state,
      this.draftKind,
      locked || (!!round && round.phase !== 'draft'),
    );
    this.renderBuildTray(locked);
    element('send-tray').hidden = this.tab !== 'send';
    this.worldUI.render();
    for (const tab of ['build', 'send'] as const) {
      const control = button(`tab-${tab}`);
      const selected = this.tab === tab;
      control.setAttribute('aria-selected', String(selected));
      control.tabIndex = selected ? 0 : -1;
    }
    const earned = income(state);
    element('income').innerHTML =
      `${icon('gold')}+${earned.gold} ${icon('meat')}+${earned.meat} / ${th('ui.wave')}`;
    element('income').title = t('hud.income', { gold: earned.gold, meat: earned.meat });
    element('income').setAttribute(
      'aria-label',
      t('hud.income', { gold: earned.gold, meat: earned.meat }),
    );
    this.tutorial.updateControls({
      draftSelected: !!this.draftKind,
      buildSelected: !!this.buildKind,
      towerSelected: !!tower,
      sendOpen: this.tab === 'send',
    });
  }

  private renderBuildTray(locked: boolean) {
    const tray = element('build-tray');
    const { faction, state, world, pending } = this.store;
    tray.hidden = this.tab !== 'build';
    // Keep card nodes stable through resource updates and countdown ticks.
    if (tray.dataset.faction !== faction) {
      tray.dataset.faction = faction;
      tray.innerHTML = buildCards(faction);
    }
    const lockReason = locked
      ? t(pending ? 'connection.wait' : 'action.unavailable')
      : state.phase !== 'prepare' || (world?.round && world.round.phase !== 'prepare')
        ? t('action.buildPhase')
        : '';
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
