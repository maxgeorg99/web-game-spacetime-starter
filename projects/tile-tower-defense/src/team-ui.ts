import { crews } from '../shared/config/crews';
import { RescueUI } from './rescue-ui';
import { unitDef } from './i18n/content';
import { crewName, crest } from './crews';
import { balance } from '../shared/config';
import { lobbyCapacities, worldBalance } from '../shared/config/world';
import { teamSizes, sides, type Side } from '../shared/config/teams';
import { canDefend, teamScore, teamMembers, underPressure } from '../shared/game/teams';
import type { WorldState } from '../shared/game/world';
import type { GameStore } from './store';
import type { IslandScene } from './IslandScene';
import { t, th, escapeHtml } from './i18n';
import { icon } from './views';

const id = (name: string) => document.getElementById(name)!;
const blocked = (disabled: boolean) => (disabled ? 'disabled' : '');

/** Team selection and mid-wave help share the same seat numbers as the map and roster. */
export class TeamUI {
  private swap?: number;
  private ally?: { slot: number; wave: number };
  private database?: string;
  private lastSetup = '';
  private lastStrip = '';
  private rescue: RescueUI;
  constructor(
    private store: GameStore,
    private scene: IslandScene,
  ) {
    this.rescue = new RescueUI(store);
    id('match-modes').onclick = (event) => {
      const mode = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-mode]');
      const world = store.world;
      if (!world || !mode || mode.disabled) {
        return;
      }
      const coop = mode.dataset.mode === 'coop';
      if (coop === !!world.teams) {
        return;
      }
      this.swap = undefined;
      const seats = world.seats.length;
      const count = coop ? seats : lobbyCapacities.find((n) => n >= seats)!;
      void store.send({ type: 'set-mode', kind: coop ? 'coop' : 'ffa', count });
    };
    id('team-setup').onclick = (event) => {
      const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button');
      if (!button || button.disabled || !store.world?.teams) {
        return;
      }
      const { size, seat, fill, remove } = button.dataset;
      if (seat !== undefined) {
        const slot = Number(seat);
        if (this.swap === undefined || store.world.teams[this.swap] === store.world.teams[slot]) {
          this.swap = this.swap === slot ? undefined : slot;
          this.render();
        } else {
          const target = this.swap;
          this.swap = undefined;
          void store.send({ type: 'swap-teams', target, count: slot });
        }
        return;
      }
      this.swap = undefined;
      if (size) {
        void store.send({ type: 'set-mode', kind: 'coop', count: Number(size) * 2 });
      } else if (fill !== undefined) {
        void store.send({ type: 'fill-coms' });
      } else if (remove !== undefined) {
        void store.send({ type: 'remove-com', target: Number(remove) });
      } else {
        (id('capacity-picker') as HTMLDialogElement).close();
      }
    };
    id('capacity-picker').addEventListener('close', () => {
      this.swap = undefined;
      this.lastSetup = '';
    });
    id('team-strip').onclick = (event) => {
      const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button');
      if (!button || button.disabled) {
        return;
      }
      const { keep, side } = button.dataset;
      if (side) {
        scene.overview(side as Side);
      }
      if (keep !== undefined) {
        scene.focusIsland(Number(keep));
        this.selectAlly(Number(keep));
      }
    };
  }
  selectAlly(slot: number) {
    const { world, ownSlot } = this.store;
    this.ally =
      world?.teams && ownSlot !== null && slot !== ownSlot && canDefend(world, ownSlot, slot)
        ? { slot, wave: world.seats[slot].state.wave }
        : undefined;
    this.rescue.select(this.ally?.slot);
    this.render();
  }
  render() {
    const { world, ownSlot, ready, pending, destination } = this.store;
    if (this.database !== destination?.database) {
      this.swap = undefined;
      this.ally = undefined;
      this.lastSetup = '';
      this.lastStrip = '';
      this.rescue.close();
      this.database = destination?.database;
    }
    const setup = id('team-setup'),
      modes = id('match-modes'),
      strip = id('team-strip');
    const lobby = world?.round?.phase === 'lobby';
    modes.hidden = !lobby || !world?.supportsTeams;
    setup.hidden = !lobby || !world?.teams;
    strip.hidden = !world?.teams || lobby || world.round?.phase === 'finished';
    document.body.classList.toggle('team-match', !strip.hidden);
    // A previous wave's choice should not mask the next keep in danger.
    if (
      this.ally &&
      (!world?.teams ||
        ownSlot === null ||
        !canDefend(world, ownSlot, this.ally.slot) ||
        world.seats[this.ally.slot].state.wave !== this.ally.wave)
    ) {
      this.ally = undefined;
    }
    this.rescue.render(this.ally?.slot);
    if (!world) {
      return;
    }
    if (!modes.hidden) {
      const disabled =
        !ready || pending || world.seats.find((s) => s.owner && !s.com)?.slot !== ownSlot;
      const key = JSON.stringify([
        world.teams,
        world.biome,
        world.seats.map((s) => [s.owner, s.name]),
        disabled,
        this.swap,
      ]);
      if (this.lastSetup !== key) {
        this.lastSetup = key;
        id('capacity-title').textContent = t('team.setup');
        modes.innerHTML = `<button data-mode="ffa" aria-pressed="${!world.teams}" ${blocked(disabled)}>${th('team.ffa')}</button>
        <button data-mode="coop" aria-pressed="${!!world.teams}" ${blocked(disabled)}>${th('team.mode')}</button>`;
        setup.innerHTML = world.teams ? this.setup(world, disabled) : '';
      }
    } else if (lobby) {
      id('capacity-title').textContent = t('match.capacity');
    }
    if (strip.hidden || !world.teams) {
      return;
    }
    const side = ownSlot === null ? undefined : world.teams[ownSlot];
    const allies = side ? teamMembers(world, side) : [];
    const score = sides.map((s) => teamScore(world, s));
    const key = JSON.stringify([
      score,
      world.biome,
      side,
      ownSlot,
      this.ally,
      allies.map((s) => [
        s.slot,
        s.state.lives,
        underPressure(s.state),
        s.name,
        world.flights.some((f) => f.to === s.slot),
      ]),
      world.round?.rescues,
    ]);
    if (this.lastStrip === key) {
      return;
    }
    this.lastStrip = key;
    strip.classList.toggle('many-keeps', allies.length > 4);
    const total = (s: Side, hp: number) => {
      const member = crews[world.biome ?? 'sky'][s];
      const name = crewName(world.biome, s);
      const label =
        (side === s ? th('team.mySide') + ' · ' : '') + th('team.score', { crew: name, hp });
      return `<button data-side="${s}" class="team-total${side === s ? ' home' : ''}" style="--side:${member.accent}" aria-label="${label}" title="${label}">${crest(world.biome, s)}<span class="crew-hp"><b>${escapeHtml(name)}</b><span>${icon('health')}${hp}</span></span></button>`;
    };
    const keeps = allies
      .map((s) => {
        const danger = underPressure(s.state);
        const incoming = world.flights.some((f) => f.to === s.slot);
        const help = world.round?.rescues?.find((r) => r.to === s.slot);
        const title = [
          th('team.keep', {
            number: s.slot + 1,
            name: s.name ?? '',
            hp: s.state.lives,
          }),
          danger && th('team.alert'),
          incoming && th('team.flight'),
          help &&
            th('team.covered', {
              from: help.from + 1,
              to: help.to + 1,
              unit: unitDef(help.unit ?? 'archer').name,
            }),
        ]
          .filter(Boolean)
          .join(' · ');
        return `<button data-keep="${s.slot}" class="team-keep${danger ? ' danger' : ''}${incoming ? ' incoming' : ''}${help ? ' reinforced' : ''}${s.slot === ownSlot ? ' home' : ''}" title="${title}" aria-label="${title}" aria-pressed="${s.slot === this.ally?.slot}">${s.state.lives ? s.slot + 1 : '×'}<span style="width:${(100 * s.state.lives) / balance.keepHealth}%"></span></button>`;
      })
      .join('');
    strip.innerHTML = total('A', score[0]) + keeps + total('B', score[1]);
  }
  private setup(world: WorldState, disabled: boolean) {
    const size = world.seats.length / 2;
    const sizes = teamSizes
      .map(
        (n) =>
          `<button data-size="${n}" aria-pressed="${n === size}" ${blocked(disabled || world.seats.slice(n * 2).some((s) => s.owner))}>${n}v${n}</button>`,
      )
      .join('');
    const list = sides
      .map((side) => {
        const members = teamMembers(world, side);
        const slots = members
          .map((s) => {
            const name = s.owner
              ? escapeHtml(s.name ?? t('world.captain', { id: s.slot + 1 }))
              : th('team.open');
            const remove =
              s.com && !disabled
                ? `<button class="team-remove" data-remove="${s.slot}" aria-label="${th('captain.removeSeat', { number: s.slot + 1 })}">×</button>`
                : '';
            return `<div class="team-seat"><button data-seat="${s.slot}" ${blocked(disabled)} aria-pressed="${this.swap === s.slot}" class="${s.owner ? '' : 'vacant'}"><b>${s.slot + 1}</b><span>${name}${s.slot === this.store.ownSlot ? th('world.you') : ''}</span></button>${remove}</div>`;
          })
          .join('');
        const crew = crews[world.biome ?? 'sky'][side];
        return `<section data-side="${side}" style="--side:${crew.accent}"><h3>${crest(world.biome, side)}<span>${escapeHtml(crewName(world.biome, side))}</span><small>${members.filter((s) => s.owner).length}/${size}</small></h3>${slots}</section>`;
      })
      .join('');
    const missing = world.seats.filter((s) => !s.owner).length;
    return `<div class="team-sizes">${sizes}</div>
      <p class="team-rules">${th('team.rules', { waves: worldBalance.matchWaves })}</p>
      <div class="team-columns">${list}</div>
      ${disabled ? '' : `<p class="team-hint">${this.swap === undefined ? th('team.swap') : th('team.swapWith', { number: this.swap + 1 })}</p>`}
      <div class="team-footer">${missing && !disabled ? `<button class="primary" data-fill>${th('team.fill', { count: missing })}</button>` : ''}
      <button data-done>${th('team.done')}</button></div>`;
  }
}
