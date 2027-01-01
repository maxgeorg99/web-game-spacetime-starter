import { crewName, crest } from './crews';
import { TeamUI } from './team-ui';
import { activeCaptain, canRaid } from '../shared/game/teams';
import { recruitDepartureWave, scaledRecruitStats } from '../shared/game/unit-balance';
import { raidSpace, stagedShips, stagingCapacity, type WorldSeat } from '../shared/game/world';
import { biomeDef, biomeIds, campaignBiome } from '../shared/config/biomes';
import { profilePicture } from '../shared/config/auth';
import { lobbyCapacities } from '../shared/config/world';
import { comCaptains, comCaptain } from '../shared/config/com';
import { t, th, escapeHtml } from './i18n';
import { assetUrl } from './assets';
import { recruitableUnits, factions, worldIslands } from './i18n/content';
import { worldBalance } from '../shared/config/world';
import type { GameStore } from './store';
import type { IslandScene } from './IslandScene';
import {
  avatar,
  icon,
  stat,
  unitTraits,
  recruitEffectDescription,
  setActionCardAvailability,
} from './views';

/** World navigation never changes whose island the HUD commands control. */
export class WorldUI {
  target: number | null = null;
  private teamUI: TeamUI;
  private rosterSignature = '';
  private comparisonSignature = '';
  private opponentSignature = '';
  private opponentValue = '';
  private signature = '';
  private failedPictures = new Set<string>();
  private rosterObserver: ResizeObserver;
  constructor(
    private store: GameStore,
    private scene: IslandScene,
    private openSend: () => void,
  ) {
    this.teamUI = new TeamUI(store, scene);
    scene.onRecruit = () => this.openSend();
    const capacityPicker = document.getElementById('capacity-picker') as HTMLDialogElement;
    document.getElementById('capacity-open')!.onclick = () => {
      this.teamUI.render();
      capacityPicker.showModal();
    };
    document.getElementById('capacity-close')!.onclick = () => capacityPicker.close();
    document.getElementById('capacity-choices')!.onclick = (event) => {
      const button = (event.target as HTMLElement).closest<HTMLButtonElement>(
        'button[data-capacity]',
      );
      if (button && !button.disabled) {
        void store.send({ type: 'set-capacity', count: Number(button.dataset.capacity) });
      }
    };
    const biomePicker = document.getElementById('biome-picker') as HTMLDialogElement;
    document.getElementById('biome-open')!.onclick = () => biomePicker.showModal();
    document.getElementById('biome-close')!.onclick = () => biomePicker.close();
    document.getElementById('biome-choices')!.onclick = (event) => {
      const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-biome]');
      if (!button || button.disabled || !button.dataset.biome) {
        return;
      }
      void store.send({ type: 'set-biome', kind: button.dataset.biome });
    };
    const navigation = document.getElementById('world-navigation')!;
    const roster = document.getElementById('world-roster')!;
    const scrollRoster = (direction: number) => {
      roster.scrollBy({
        top: direction * roster.clientHeight * 0.8,
        behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
      });
    };
    document.getElementById('roster-up')!.onclick = () => scrollRoster(-1);
    document.getElementById('roster-down')!.onclick = () => scrollRoster(1);
    roster.addEventListener('scroll', () => this.updateRosterOverflow(), { passive: true });
    this.rosterObserver = new ResizeObserver(() => this.updateRosterOverflow());
    this.rosterObserver.observe(roster);
    navigation.hidden = !store.online;
    document.getElementById('world-controls')!.hidden = !store.online;
    scene.onInspect = (slot) => {
      if (
        store.world &&
        store.ownSlot !== null &&
        activeCaptain(store.world, store.world.seats[store.ownSlot]) &&
        canRaid(store.world, store.ownSlot, slot)
      ) {
        this.target = slot;
        this.openSend();
        this.render(true);
      }
    };
    navigation.onclick = (event) => {
      const button = (event.target as HTMLElement).closest<HTMLButtonElement>(
        'button[data-island]',
      );
      if (!button) {
        return;
      }
      const slot = Number(button.dataset.island);
      scene.focusIsland(slot);
      if (store.world && store.ownSlot !== null && canRaid(store.world, store.ownSlot, slot)) {
        this.target = slot;
      } else {
        this.teamUI.selectAlly(slot);
      }
      this.render(true);
    };
    document.getElementById('world-home')!.onclick = () => scene.focusIsland(store.ownSlot ?? 0);
    document.getElementById('world-overview')!.onclick = () => scene.overview();
    const picker = document.getElementById('captain-picker') as HTMLDialogElement;
    const choices = document.getElementById('captain-choices')!;
    document.getElementById('add-com')!.onclick = () => {
      choices.querySelectorAll<HTMLSelectElement>('select').forEach((quantity) => {
        quantity.value = '1';
      });
      this.render(true);
      picker.showModal();
    };
    document.getElementById('captain-picker-close')!.onclick = () => picker.close();
    choices.onchange = (event) => {
      const quantity = event.target as HTMLSelectElement;
      const button =
        quantity.parentElement?.querySelector<HTMLButtonElement>('button[data-captain]');
      const captain = comCaptains.find(({ id }) => id === button?.dataset.captain);
      if (button && captain) {
        const count = Number(quantity.value);
        button.textContent = t('captain.addCount', { count });
        button.setAttribute(
          'aria-label',
          t('captain.addNamedCount', { count, name: captain.name }),
        );
      }
    };
    choices.onclick = (event) => {
      const remove = (event.target as HTMLElement).closest<HTMLButtonElement>(
        'button[data-remove-com]',
      );
      if (remove && !remove.disabled) {
        void store.send({ type: 'remove-com', target: Number(remove.dataset.removeCom) });
        return;
      }
      const button = (event.target as HTMLElement).closest<HTMLButtonElement>(
        'button[data-captain]',
      );
      if (!button || button.disabled) {
        return;
      }
      const captain = comCaptains.find((captain) => captain.id === button.dataset.captain);
      if (!captain) {
        return;
      }
      const existing = store.world?.seats.find(
        (seat) => seat.com && comCaptain(seat.com.captain, seat.slot).id === captain.id,
      );
      const count = Number(button.parentElement?.querySelector('select')?.value ?? 1);
      void store
        .send(
          existing && (store.world?.seats.length ?? 4) <= 4
            ? { type: 'remove-com', target: existing.slot }
            : count > 1
              ? { type: 'add-coms', kind: captain.id, count }
              : { type: 'add-com', kind: captain.id },
        )
        .then(() => {
          const focus = document.activeElement;
          if (picker.open && (focus === document.body || focus === picker)) {
            const card = choices.querySelector(`[data-personality="${captain.id}"]`);
            card
              ?.querySelector<HTMLElement>('select:not(:disabled), button:not(:disabled), summary')
              ?.focus({ preventScroll: true });
          }
        });
    };
    const opponent = document.getElementById('opponent') as HTMLButtonElement;
    const opponentPicker = document.getElementById('opponent-picker') as HTMLDialogElement;
    const opponentChoices = document.getElementById('opponent-choices')!;
    opponent.onclick = () => {
      opponentPicker.showModal();
      opponentChoices.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus();
    };
    opponentChoices.onclick = (event) => {
      const card = (event.target as HTMLElement).closest<HTMLButtonElement>(
        'button[data-opponent]',
      );
      if (card) {
        this.target = Number(card.dataset.opponent);
        this.render(true);
        opponentPicker.close();
      }
    };
    const comparison = document.getElementById('recruit-compare') as HTMLDialogElement;
    document.getElementById('recruit-compare-open')!.onclick = () => comparison.showModal();
    for (const container of [roster, opponent, opponentChoices]) {
      container.addEventListener(
        'error',
        (event) => {
          const portrait = event.target;
          if (
            portrait instanceof HTMLImageElement &&
            portrait.classList.contains('account-photo')
          ) {
            this.failedPictures.add(portrait.src);
            portrait.classList.remove('account-photo');
            portrait.src = portrait.dataset.fallback!;
          }
        },
        { capture: true },
      );
    }
    document.getElementById('send-cards')!.onclick = (event) => {
      const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-send]');
      if (
        button?.dataset.send &&
        button.getAttribute('aria-disabled') !== 'true' &&
        this.target !== null
      ) {
        void store.send({
          type: 'send',
          kind: button.dataset.send,
          target: this.target,
          count: 1,
        });
      }
    };
    store.subscribe(() => this.render());
    this.render();
  }
  private captainCard(seat: WorldSeat) {
    const island = worldIslands[seat.slot];
    const faction = factions[island.faction];
    const fallback = assetUrl(
      `art/${seat.com ? comCaptain(seat.com.captain, seat.slot).portrait : faction.avatar}.png`,
    );
    const picture = seat.owner && !seat.com ? profilePicture(seat.picture) : '';
    const photo = picture && !this.failedPictures.has(picture) ? picture : '';
    const side = this.store.world?.teams?.[seat.slot];
    const flag = side ? crest(this.store.world?.biome, side) : '';
    const display =
      side && seat.com ? comCaptain(seat.com.captain, seat.slot).name : (seat.name ?? island.name);
    const status =
      seat.state.phase === 'lost'
        ? th(this.store.world?.teams ? 'team.fallen' : 'world.defeated')
        : seat.owner
          ? stat('health', seat.state.lives)
          : th('world.unclaimed');
    return `
      <span class="captain-frame" style="--captain-color:#${island.color.toString(16).padStart(6, '0')}">
        <img class="captain-avatar${photo ? ' account-photo' : ''}" src="${escapeHtml(photo || fallback)}" data-fallback="${escapeHtml(fallback)}" alt="${th('world.captainColor', { color: faction.name })}">
      </span>
      <span class="captain-card-info"><b>${flag}${seat.slot + 1} · ${escapeHtml(display)}${seat.slot === this.store.ownSlot ? th('world.you') : ''}</b>
        <small data-health="${seat.state.lives}">${status}</small>
      </span>`;
  }
  private renderOpponentPicker(
    opponents: WorldSeat[],
    traffic?: Map<number, ReturnType<typeof raidSpace>>,
  ) {
    const trigger = document.getElementById('opponent') as HTMLButtonElement;
    const selected = opponents.find((seat) => seat.slot === this.target);
    const value = selected ? this.captainCard(selected) : th('world.noOpponent');
    if (value !== this.opponentValue) {
      this.opponentValue = value;
      document.getElementById('opponent-value')!.innerHTML = value;
    }
    trigger.disabled = !selected;

    const choices = document.getElementById('opponent-choices')!;
    const signature = JSON.stringify(
      opponents.map((seat) => [
        seat.slot,
        this.store.world?.teams?.[seat.slot],
        this.store.world?.biome,
        seat.name,
        seat.picture,
        !!seat.com,
        seat.com?.captain,
      ]),
    );
    if (signature !== this.opponentSignature) {
      this.opponentSignature = signature;
      const focused = choices.contains(document.activeElement)
        ? (document.activeElement as HTMLElement).dataset.opponent
        : undefined;
      const scroll = choices.scrollTop;
      choices.innerHTML = opponents.length
        ? opponents
            .map(
              (seat) =>
                `<button class="captain-card" data-opponent="${seat.slot}">${this.captainCard(seat)}<span class="opponent-indicator" aria-hidden="true">✓</span></button>`,
            )
            .join('')
        : `<p>${th('world.noOpponent')}</p>`;
      choices.scrollTop = scroll;
      if (focused !== undefined) {
        const next =
          choices.querySelector<HTMLButtonElement>(`[data-opponent="${focused}"]`) ??
          choices.querySelector<HTMLButtonElement>(`[data-opponent="${this.target}"]`) ??
          document.querySelector<HTMLButtonElement>('#opponent-picker form button');
        next?.focus();
      }
    }
    for (const seat of opponents) {
      const card = choices.querySelector<HTMLButtonElement>(`[data-opponent="${seat.slot}"]`)!;
      card.setAttribute('aria-pressed', String(seat.slot === this.target));
      const health = card.querySelector('small')!;
      const road = traffic?.get(seat.slot);
      const key = road
        ? [seat.state.lives, road.reserved, road.limit, road.remaining].join('/')
        : String(seat.state.lives);
      if (health.dataset.health !== key) {
        health.dataset.health = key;
        const space = road
          ? `<span class="raid-space${road.remaining ? '' : ' full'}">${th('team.raidRoom', { number: seat.slot + 1, used: road.reserved, limit: road.limit })}</span>`
          : '';
        health.innerHTML = stat('health', seat.state.lives) + space;
      }
    }
  }
  private updateRosterOverflow() {
    const navigation = document.getElementById('world-navigation')!;
    const roster = document.getElementById('world-roster')!;
    const above = roster.scrollTop > 2;
    const below = roster.scrollHeight - roster.clientHeight - roster.scrollTop > 2;
    navigation.classList.toggle('has-above', above);
    navigation.classList.toggle('has-below', below);
    document.getElementById('roster-up')!.hidden = !above;
    document.getElementById('roster-down')!.hidden = !below;
  }
  render(force = false) {
    const world = this.store.world ?? { seats: [], flights: [] };
    const selectedBiome = this.store.world?.biome ?? campaignBiome(this.store.state.campaign);
    const opponents = world.seats.filter(
      (seat) =>
        this.store.world &&
        this.store.ownSlot !== null &&
        canRaid(this.store.world, this.store.ownSlot, seat.slot),
    );
    if (!opponents.some((seat) => seat.slot === this.target)) {
      this.target = opponents[0]?.slot ?? null;
    }
    const ownSeat = world.seats.find((seat) => seat.slot === this.store.ownSlot);
    const staged = !!this.store.world?.round;
    const departureWave =
      staged && ownSeat ? recruitDepartureWave(this.store.world!, ownSeat) : undefined;
    const recruitmentClosed =
      departureWave !== undefined && departureWave > worldBalance.matchWaves;
    const traffic =
      this.store.world?.teams && departureWave && !recruitmentClosed
        ? new Map(
            opponents.map((seat) => [
              seat.slot,
              raidSpace(this.store.world!, seat.slot, departureWave),
            ]),
          )
        : undefined;
    const targetSpace = this.target === null ? undefined : traffic?.get(this.target);
    const previewWave = departureWave && Math.min(departureWave, worldBalance.matchWaves);
    const ships = ownSeat ? stagedShips(ownSeat) : [];
    const room =
      staged && ownSeat && this.target !== null
        ? stagingCapacity(this.store.world!, ownSeat, this.target)
        : 0;
    const flightCount = world.flights.filter((flight) => flight.from === this.store.ownSlot).length;
    const signature = JSON.stringify([
      world.seats.map((seat) => [
        seat.owner,
        seat.name,
        seat.picture,
        seat.com?.captain,
        !!seat.com,
        seat.state.lives,
        seat.state.phase,
        seat.state.wave,
      ]),
      this.store.world?.teams,
      this.store.state.meat,
      this.store.pending,
      this.store.error,
      this.store.ready,
      this.store.world?.round?.phase,
      selectedBiome,
      this.target,
      flightCount,
      departureWave,
      ownSeat?.staging,
      traffic && [...traffic],
      room,
      this.store.ownSlot,
    ]);
    this.teamUI.render();
    if (!force && signature === this.signature) {
      return;
    }
    this.signature = signature;
    document.body.dataset.biome = selectedBiome;
    const host = world.seats.find((seat) => seat.owner && !seat.com)?.slot === this.store.ownSlot;
    const canManage = host && this.store.world?.round?.phase === 'lobby';
    const inLobby = this.store.world?.round?.phase === 'lobby';
    const capacityButton = document.getElementById('capacity-open')!;
    const biomeButton = document.getElementById('biome-open') as HTMLButtonElement;
    const addCom = document.getElementById('add-com') as HTMLButtonElement;
    const fill = document.getElementById('team-fill') as HTMLButtonElement;
    capacityButton.hidden = !inLobby;
    biomeButton.hidden = !inLobby;
    const picker = document.getElementById('captain-picker') as HTMLDialogElement;
    if (!canManage && picker.open) {
      picker.close();
    }
    if (!inLobby) {
      for (const id of ['biome-picker', 'capacity-picker']) {
        const dialog = document.getElementById(id) as HTMLDialogElement;
        if (dialog.open) {
          dialog.close();
        }
      }
    }
    if (inLobby) {
      const capacity = world.seats.length || 4;
      const coop = !!this.store.world?.teams;
      const freeSeats = world.seats.filter((seat) => !seat.owner).length;
      document.getElementById('capacity-summary')!.textContent = coop
        ? `${capacity / 2}v${capacity / 2}`
        : `${capacity - freeSeats}/${capacity}`;
      document.getElementById('capacity-choices')!.hidden = coop;
      document.getElementById('capacity-choices')!.innerHTML = lobbyCapacities
        .map((count) => {
          const selected = capacity === count;
          const occupied = world.seats.slice(count).some((seat) => seat.owner);
          const disabled = !canManage || !this.store.ready || this.store.pending || occupied;
          return `<button class="capacity-choice" data-capacity="${count}" aria-pressed="${selected}" ${disabled ? 'disabled' : ''}>
        ${capacityArt(count)}
        <small>${th('capacity.upTo')}</small><strong>${count}</strong><small>${th('match.capacity')}</small>
        ${selected ? '<span class="biome-selected" aria-hidden="true"><svg viewBox="0 0 20 20" fill="none"><path d="m4 10 4 4 8-8" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg></span>' : ''}
        ${occupied ? `<span class="capacity-locked">${th('capacity.occupied')}</span>` : ''}
      </button>`;
        })
        .join('');
      document.getElementById('capacity-status')!.textContent =
        this.store.error || (canManage ? '' : t('capacity.hostOnly'));
      biomeButton.innerHTML = `<img src="${assetUrl(`art/${biomeDef(selectedBiome).thumbnail}`)}" alt=""><span>${th(`biome.${selectedBiome}`)}</span>`;
      biomeButton.title = `${t('biome.choose')}: ${t(`biome.${selectedBiome}`)}`;
      biomeButton.setAttribute('aria-label', biomeButton.title);
      document.getElementById('biome-choices')!.innerHTML = biomeIds
        .map(
          (id) =>
            `<button class="biome-choice" data-biome="${id}" aria-pressed="${id === selectedBiome}" ${!canManage || !this.store.ready || this.store.pending ? 'disabled' : ''}>
        <img src="${assetUrl(`art/${biomeDef(id).thumbnail}`)}" alt="">
        <strong>${th(`biome.${id}`)}</strong>${coop ? `<small class="crew-pair"><span>${crest(id, 'A')}${escapeHtml(crewName(id, 'A'))}</span><span>${crest(id, 'B')}${escapeHtml(crewName(id, 'B'))}</span></small>` : `<small>${th('biome.waves')}</small>`}
        ${id === selectedBiome ? `<span class="biome-selected" aria-hidden="true"><svg viewBox="0 0 20 20" fill="none"><path d="m4 10 4 4 8-8" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg></span>` : ''}
      </button>`,
        )
        .join('');
      document.getElementById('biome-status')!.textContent =
        this.store.error || (canManage ? '' : t('biome.hostOnly'));
      const largeLobby = capacity > 4;
      const full = freeSeats === 0;
      const canEditCaptains = canManage && this.store.ready && !this.store.pending;
      addCom.hidden = !canManage || (full && !world.seats.some((seat) => seat.com));
      addCom.disabled = !canEditCaptains;
      addCom.textContent = t(full ? 'match.removeCom' : 'match.addCom');
      fill.hidden = !canManage || !coop || full;
      fill.disabled = !canEditCaptains;
      fill.textContent = t('team.fill', { count: freeSeats });
      const hint = document.getElementById('captain-picker-hint')!;
      document.getElementById('captain-picker-title')!.textContent = t(
        coop ? 'team.choose' : 'captain.choose',
      );
      const hintText =
        largeLobby || coop ? t('captain.freeSeats', { count: freeSeats }) : t('captain.hint');
      if (hint.textContent !== hintText) {
        hint.textContent = hintText;
      }
      const choices = document.getElementById('captain-choices')!;
      choices.innerHTML = comCaptains
        .map((captain) => {
          const copies = world.seats.filter(
            (seat) => seat.com && comCaptain(seat.com.captain, seat.slot).id === captain.id,
          );
          const selected = !largeLobby && copies.length > 0;
          const disabled = !canEditCaptains || (!selected && full);
          const previous = choices.querySelector(`[data-personality="${captain.id}"]`);
          const maxQuantity = Math.max(1, freeSeats);
          const count = Math.min(
            Number(previous?.querySelector('select')?.value || 1),
            maxQuantity,
          );
          const options = largeLobby
            ? Array.from({ length: maxQuantity }, (_, index) => {
                const value = index + 1;
                return `<option value="${value}"${value === count ? ' selected' : ''}>${value}</option>`;
              }).join('')
            : '';
          const addLabel = largeLobby
            ? th('captain.addNamedCount', { count, name: captain.name })
            : th(selected ? 'match.removeNamedCom' : 'captain.addNamed', { name: captain.name });
          const actionLabel = selected
            ? th('captain.remove')
            : full
              ? th('captain.full')
              : largeLobby
                ? th('captain.addCount', { count })
                : th('captain.add');
          return `<article class="captain-choice ${selected ? 'selected' : ''}" data-personality="${captain.id}">
        <div class="captain-portrait-stage"><img src="${assetUrl(`art/${captain.portrait}.png`)}" alt="${escapeHtml(captain.name)}"></div>
        <h3>${escapeHtml(captain.name)}</h3>
        <strong class="captain-playstyle">${th(`captain.${captain.id}.style`)}</strong>
        <p>${th(`captain.${captain.id}.description`)}</p>
        <div class="captain-actions${largeLobby ? ' captain-batch' : ''}">
          ${largeLobby ? `<select aria-label="${th('captain.quantity', { name: captain.name })}" ${disabled ? 'disabled' : ''}>${options}</select>` : ''}
          <button data-captain="${captain.id}" ${disabled ? 'disabled' : ''} aria-label="${addLabel}">${actionLabel}</button>
        </div>
        ${
          largeLobby && copies.length
            ? `<details class="captain-seats"${previous?.querySelector('details')?.open ? ' open' : ''}>
              <summary class="disclosure-summary">${th('captain.inLobbyCount', { count: copies.length })}</summary>
              ${copies.map((seat) => `<button data-remove-com="${seat.slot}" ${canEditCaptains ? '' : 'disabled'}>${th('captain.removeSeat', { number: seat.slot + 1 })}</button>`).join('')}
            </details>`
            : `<small>${largeLobby ? th('captain.inLobbyCount', { count: 0 }) : selected ? th('captain.inSession') : th(`captain.${captain.id}.signature`)}</small>`
        }
      </article>`;
        })
        .join('');
      document.getElementById('captain-picker-status')!.textContent = this.store.error;
    }
    const roster = document.getElementById('world-roster')!;
    const scroll = roster.scrollTop;
    const focused = roster.contains(document.activeElement)
      ? (document.activeElement as HTMLElement).dataset.island
      : undefined;
    const teams = this.store.world?.teams;
    const first = teams?.[this.store.ownSlot ?? 0];
    const ordered = teams
      ? [...world.seats].sort(
          (a, b) => Number(teams[b.slot] === first) - Number(teams[a.slot] === first),
        )
      : world.seats;
    roster.innerHTML = ordered
      .filter((seat) => !this.store.world?.round || seat.owner)
      .map((seat) => {
        const name = seat.name ?? worldIslands[seat.slot].name;
        const defeated = seat.state.phase === 'lost';
        const caption = teams
          ? `${crewName(selectedBiome, teams[seat.slot])} · ${seat.slot + 1} · ${name}`
          : name;
        const label = defeated
          ? `${caption} · ${t(teams ? 'team.fallen' : 'world.defeated')}`
          : caption;
        return `
      <button aria-label="${escapeHtml(label)}" title="${escapeHtml(label)}" data-island="${seat.slot}" class="captain-card${seat.slot === this.store.ownSlot ? ' own-island' : ''}">
        ${this.captainCard(seat)}
      </button>
    `;
      })
      .join('');
    roster.scrollTop = scroll;
    if (focused) {
      roster
        .querySelector<HTMLElement>(`[data-island="${focused}"]`)
        ?.focus({ preventScroll: true });
    }
    requestAnimationFrame(() => this.updateRosterOverflow());
    this.renderOpponentPicker(opponents, traffic);
    const phase = this.store.world?.round?.phase;
    let lockReason = '';
    if (
      !this.store.ready ||
      this.store.ownSlot === null ||
      !this.store.world ||
      !activeCaptain(this.store.world, ownSeat)
    ) {
      lockReason = t('action.unavailable');
    } else if (this.store.pending) {
      lockReason = t('connection.wait');
    } else if (phase === 'lobby') {
      lockReason = t('action.recruitPhase');
    } else if (phase === 'finished') {
      lockReason = t('match.finished');
    } else if (recruitmentClosed) {
      lockReason = t('world.recruitmentClosed');
    } else if (this.target === null) {
      lockReason = t('world.noOpponent');
    } else if (targetSpace?.remaining === 0) {
      lockReason = t('team.raidFull');
    } else if (staged ? room <= 0 : flightCount >= worldBalance.maxFlightsPerCaptain) {
      lockReason = t('action.recruitCapacity');
    }
    const cards = document.getElementById('send-cards')!;
    // Keep buttons and scroll positions stable across server acknowledgements.
    const rosterSignature = `${this.store.faction}:${staged}`;
    if (rosterSignature !== this.rosterSignature) {
      this.rosterSignature = rosterSignature;
      cards.innerHTML = recruitableUnits
        .map((unit) => {
          const label = th(staged ? 'world.stageUnit' : 'world.sendUnit', {
            unit: unit.name,
            cost: unit.meatCost,
          });
          return `<button type="button" class="action-card recruit-card" data-send="${unit.id}" aria-label="${label}">
          ${avatar(unit, this.store.faction)}
          <span class="recruit-card-body"><span class="card-name">${escapeHtml(unit.name)}</span>
          <span class="card-cost">${icon('meat')}${unit.meatCost}</span></span>
        </button>`;
        })
        .join('');
    }
    const comparisonSignature = `${this.store.faction}:${previewWave ?? 'base'}`;
    if (comparisonSignature !== this.comparisonSignature) {
      this.comparisonSignature = comparisonSignature;
      document.getElementById('unit-comparison')!.innerHTML =
        `<div class="comparison-legend">
          <span>${icon('health')} ${th('stat.health')}</span>
          <span>${icon('speed')} ${th('stat.speed')}</span>
          <span>${icon('keep-damage')} ${th('stat.leak')}</span>
        </div>` +
        recruitableUnits
          .map((unit) => {
            const stats = previewWave ? scaledRecruitStats(unit.id, previewWave) : unit;
            return `<article class="unit-comparison-row">
          <header>${avatar(unit, this.store.faction)}<h3>${escapeHtml(unit.name)}</h3></header>
          <div class="unit-stats">${stat('health', stats.health)}${stat('speed', Number(stats.speed.toFixed(2)))}${stat('leak', unit.leak)}</div>
          <div class="unit-traits">${unitTraits({ ...unit, ...stats })}</div>
          <p>${recruitEffectDescription(unit.id)}</p>
        </article>`;
          })
          .join('');
    }
    for (const unit of recruitableUnits) {
      const card = cards.querySelector<HTMLButtonElement>(`[data-send="${unit.id}"]`)!;
      const costReason =
        unit.meatCost > this.store.state.meat ? t('action.needMeat', { meat: unit.meatCost }) : '';
      setActionCardAvailability(card, card.getAttribute('aria-label')!, lockReason, costReason);
    }
    const capacity = document.getElementById('send-capacity')!;
    const cargo = ships.map((ship) =>
      t('world.stagedShip', {
        count: ship.troops.length,
        max: worldBalance.maxFlightUnits,
        target: world.seats[ship.target]?.name ?? String(ship.target + 1),
      }),
    );
    capacity.title = targetSpace ? cargo.join(' · ') : '';
    capacity.textContent = recruitmentClosed
      ? t('world.recruitmentClosed')
      : staged
        ? [
            t('world.stagingCapacity', {
              count: ownSeat?.staging?.length ?? 0,
              max: worldBalance.maxFlightsPerCaptain * worldBalance.maxFlightUnits,
            }),
            ...(targetSpace && this.target !== null
              ? [
                  targetSpace.remaining
                    ? t('team.raidRoom', {
                        number: this.target + 1,
                        used: targetSpace.reserved,
                        limit: targetSpace.limit,
                      })
                    : t('team.raidFull'),
                ]
              : cargo),
          ].join(' · ')
        : t('world.airshipCapacity', {
            count: flightCount,
            max: worldBalance.maxFlightsPerCaptain,
          });
  }
}

/** Small archipelago diagrams make the three lobby sizes recognizable without extra copy. */
function capacityArt(count: number): string {
  const columns = count === 4 ? 2 : 4;
  const rows = count / columns;
  const colors = ['#779a82', '#c3af70', '#b78370', '#9789ad'];
  const islands = Array.from({ length: count }, (_, i) => {
    const x = 90 + ((i % columns) - (columns - 1) / 2) * 35;
    const y = 58 + (Math.floor(i / columns) - (rows - 1) / 2) * 23;
    return `<g transform="translate(${x} ${y})"><path d="m-13 0 13 7 13-7-4 10-9 4-9-4z" fill="#6e7568"/><path d="m-13 0 13-7 13 7-13 7z" fill="${colors[i % 4]}"/><path d="m-6 0 6-3 6 3" fill="none" stroke="#ebe1bc" stroke-width="2"/></g>`;
  }).join('');
  return `<svg class="capacity-art" viewBox="0 0 180 120" aria-hidden="true"><rect x="2" y="2" width="176" height="116" rx="10" fill="#e4e9dd"/><path d="M15 30h25m105 60h20M25 95h20" stroke="#f7f6eb" stroke-width="4" stroke-linecap="round"/>${islands}</svg>`;
}
