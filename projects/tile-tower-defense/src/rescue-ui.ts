import { teamBalance, type RescueSquad } from '../shared/config/teams';
import { rescueBlocked, rescueOptions, rescueTarget, underPressure } from '../shared/game/teams';
import { t, th, escapeHtml } from './i18n';
import { unitDef } from './i18n/content';
import type { GameStore } from './store';
import { avatar, icon } from './views';

const id = (name: string) => document.getElementById(name)!;

/** A squad tap is the only action that spends meat. Lock the target while choosing. */
export class RescueUI {
  private root = id('rescue');
  private toggle = id('rescue-toggle') as HTMLButtonElement;
  private panel = id('rescue-panel');
  private cards = id('rescue-options');
  private pinned?: number;
  private target?: number;
  private wave = 0;
  private lastCards = '';
  private lastStatus = '';

  constructor(private store: GameStore) {
    this.toggle.onclick = () => {
      if (!this.panel.hidden) {
        this.close();
        return;
      }
      this.pinned = this.target;
      this.toggle.setAttribute('aria-expanded', 'true');
      this.panel.hidden = false;
    };
    id('rescue-close').onclick = () => this.close(true);
    this.cards.onclick = (event) => {
      const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-rescue]');
      if (!button || button.disabled || this.pinned === undefined || this.panel.hidden) {
        return;
      }
      void this.store.send({
        type: 'reinforce',
        kind: button.dataset.rescue,
        target: this.pinned,
        count: this.wave,
      });
    };
    document.addEventListener('pointerdown', (event) => {
      if (
        !this.panel.hidden &&
        !(event.target as Element).closest('#rescue, [data-keep], [data-island]')
      ) {
        this.close();
      }
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && !this.panel.hidden) {
        this.close(true);
      }
    });
  }

  select(slot?: number) {
    if (!this.panel.hidden) {
      this.pinned = slot;
      if (slot === undefined) {
        this.close();
      }
    }
  }

  close(focus = false) {
    this.pinned = undefined;
    this.panel.hidden = true;
    this.toggle.setAttribute('aria-expanded', 'false');
    if (focus) {
      this.toggle.focus({ preventScroll: true });
    }
  }

  render(selected?: number) {
    const { world, ownSlot, pending, ready } = this.store;
    const round = world?.round;
    const sent = round?.rescues?.find((r) => r.from === ownSlot);
    const target =
      world?.teams && round?.phase === 'combat' && ownSlot !== null
        ? rescueTarget(world, ownSlot, sent?.to ?? this.pinned ?? selected)
        : undefined;
    if (!target || ownSlot === null || !world) {
      if (!this.root.hidden) {
        this.close();
        this.root.hidden = true;
        this.lastStatus = '';
      }
      return;
    }
    const wave = target.state.wave + 1;
    if (this.pinned !== undefined && (target.slot !== this.pinned || wave !== this.wave || sent)) {
      this.close();
    }
    this.root.hidden = false;
    this.target = target.slot;
    this.wave = wave;
    const squads = rescueOptions(world);
    const reasons = squads.map((squad) => rescueBlocked(world, ownSlot, target.slot, wave, squad));
    const danger = underPressure(target.state);
    const number = (sent?.to ?? target.slot) + 1;
    const name = target.name ?? t('world.captain', { id: number });
    const key = JSON.stringify([
      ownSlot,
      number,
      name,
      target.state.lives,
      danger,
      reasons,
      sent,
      ready,
      pending,
    ]);
    if (this.lastStatus === key) {
      return;
    }
    this.lastStatus = key;
    const reason = reasons.includes(undefined) ? undefined : reasons[0];
    const label = sent
      ? t('team.help.sent', { number })
      : reason && reason !== 'meat'
        ? t(`team.help.${reason}`, { number })
        : t(danger ? 'team.help.urgent' : 'team.help', { number });
    const detail = sent
      ? escapeHtml(unitDef(sent.unit ?? 'archer').name)
      : reason === 'meat'
        ? th('action.needMeat', { meat: Math.min(...squads.map((s) => s.cost)) })
        : `${icon('health')}${target.state.lives}`;
    this.root.dataset.state = sent ? 'sent' : reason ? 'blocked' : danger ? 'danger' : 'ready';
    this.toggle.disabled = !!sent || !ready || pending || (!!reason && reason !== 'meat');
    this.toggle.title = sent ? label : t('team.keep', { number, name, hp: target.state.lives });
    id('rescue-label').textContent = label;
    id('rescue-detail').innerHTML = detail;
    id('rescue-target').textContent = `#${number} · ${name}`;
    id('rescue-prompt').textContent =
      reason && reason !== 'meat'
        ? label
        : t('team.help.prompt', { seconds: teamBalance.rescue.seconds });
    const cardKey = `${this.store.faction}:${squads.length}`;
    if (cardKey !== this.lastCards) {
      this.lastCards = cardKey;
      this.cards.innerHTML = squads.map((squad) => this.card(squad)).join('');
    }
    squads.forEach((squad, i) => {
      const button = this.cards.children[i] as HTMLButtonElement;
      button.disabled = !ready || pending || !!reasons[i];
      const hint = t('team.help.send', {
        unit: unitDef(squad.unit).name,
        quantity: squad.count,
        cost: squad.cost,
        number,
      });
      const role = t(`team.help.${squad.unit}`);
      button.title = reasons[i] === 'meat' ? t('action.needMeat', { meat: squad.cost }) : role;
      button.setAttribute('aria-label', `${hint} · ${role}`);
    });
  }

  private card({ unit, count, cost }: RescueSquad) {
    const def = unitDef(unit);
    return `<button data-rescue="${unit}">
      <span class="rescue-avatar">${avatar(def, this.store.faction)}${count > 1 ? `<b>×${count}</b>` : ''}</span>
      <strong>${escapeHtml(def.name)}</strong>
      <small>${th(`team.help.${unit}`)}</small>
      <span class="rescue-cost">${icon('meat')}${cost}</span>
    </button>`;
  }
}
