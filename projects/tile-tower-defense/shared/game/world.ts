import { recruitAbility } from './recruit-effects';
import { recruitDepartureWave, scaledRecruitStats, type RecruitStats } from './unit-balance';
import { combatSpeed } from './speed';
import { biomeDef, type BiomeId } from '../config/biomes';
import { campaignWaves } from '../config/campaigns';
import { statistics } from './statistics';
import { comCaptains, comCaptain, type ComCaptainId } from '../config/com';
import { migrateMages } from './magic';
import { recruitableUnits } from '../config/bevy-units';
import { balance, unitDef } from '../config';
import {
  expeditions,
  worldBalance,
  worldIslands,
  lobbyCapacities,
  type LobbyCapacity,
} from '../config/world';
import { draftOffers } from './drafting';
import { fresh, command, expansionCells, finishWave } from './rules';
import { step } from './combat';
import type { Command, State } from './model';

export interface StagedTroop {
  unit: string;
  target: number;
  cost: number;
}
export interface WorldSeat {
  staging?: StagedTroop[];
  /** Synthetic owner IDs never authenticate as a SpacetimeDB identity. */
  com?: { captain?: ComCaptainId; seed?: number; decisionIn: number; raidIn: number };
  name?: string;
  /** Provider image from verified account claims; absent on older saves and guest seats. */
  picture?: string;
  slot: number;
  owner: string | null;
  sequence: number;
  cycles: number;
  state: State;
}
export interface Flight {
  /** Frozen at departure; absent on old and independent-world flights. */
  recruitWave?: number;
  recruitStats?: Record<string, RecruitStats>;
  /** Mixed manifests; absent on legacy single-unit flights. */
  units?: string[];
  id: number;
  from: number;
  to: number;
  unit: string;
  remaining: number;
  count: number;
  elapsed: number;
  nextSpawn: number;
}
export interface WorldState {
  biome?: BiomeId;
  version: 1;
  seed?: number;
  comSerial?: number;
  seats: WorldSeat[];
  flights: Flight[];
  nextFlight: number;
  // Absent on existing worlds: preserve their independent campaigns.
  round?: {
    /** 'prepare' is accepted for saved matches and advances directly to combat. */
    phase: 'lobby' | 'draft' | 'prepare' | 'combat' | 'finished';
    remaining: number;
    waveLimitReached?: true;
    /** Unaccelerated scheduler time, reset with each combat phase. */
    combatElapsed?: number;
    speedVotes?: number[];
    /** Fractional fixed-step credit, persisted across server restarts. */
    stepRemainder?: number;
  };
}
export type WorldAction =
  | { type: 'begin' }
  | { type: 'speed-vote'; count: number }
  | { type: 'set-biome'; kind: string }
  | { type: 'set-capacity'; count: number }
  | { type: 'add-com'; kind?: string }
  | { type: 'add-coms'; kind: string; count: number }
  | { type: 'remove-com'; target: number }
  | Command
  | { type: 'send'; target: number; kind: string; count: number };
/** Ships pack mixed troops by destination, preserving purchase order per target. */
export function stagedShips(seat: WorldSeat): { target: number; troops: StagedTroop[] }[] {
  const ships: { target: number; troops: StagedTroop[] }[] = [];
  for (const troop of seat.staging ?? []) {
    let ship = ships.find(
      (ship) => ship.target === troop.target && ship.troops.length < worldBalance.maxFlightUnits,
    );
    if (!ship) {
      ship = { target: troop.target, troops: [] };
      ships.push(ship);
    }
    ship.troops.push(troop);
  }
  return ships;
}
export function stagingCapacity(world: WorldState, seat: WorldSeat, target: number): number {
  if (world.round && recruitDepartureWave(world, seat) > worldBalance.matchWaves) {
    return 0;
  }
  const ships = stagedShips(seat);
  const space =
    ships
      .filter((ship) => ship.target === target)
      .reduce((sum, ship) => sum + worldBalance.maxFlightUnits - ship.troops.length, 0) +
    (worldBalance.maxFlightsPerCaptain - ships.length) * worldBalance.maxFlightUnits;
  const reserved =
    world.seats.reduce(
      (sum, other) => sum + (other.staging ?? []).filter((troop) => troop.target === target).length,
      0,
    ) +
    world.flights
      .filter((flight) => flight.to === target)
      .reduce((sum, flight) => sum + flight.remaining, 0);
  return Math.max(0, Math.min(space, worldBalance.maxIncomingUnits - reserved));
}
function dispatchStaged(world: WorldState) {
  for (const seat of world.seats) {
    if (!seat.owner || seat.state.phase === 'lost') {
      seat.staging = [];
      continue;
    }
    for (const ship of stagedShips(seat)) {
      const target = world.seats[ship.target];
      if (!target?.owner || target.state.phase === 'lost') {
        const refund = ship.troops.reduce((sum, troop) => sum + troop.cost, 0);
        seat.state.meat += refund;
        statistics(seat.state).meatSpent -= refund;
        continue;
      }
      const units = ship.troops.map((troop) => troop.unit);
      const recruitWave = recruitDepartureWave(world, seat);
      const recruitStats = Object.fromEntries(
        [...new Set(units)].map((kind) => [kind, scaledRecruitStats(kind, recruitWave)]),
      );
      world.flights.push({
        id: world.nextFlight++,
        from: seat.slot,
        to: ship.target,
        unit: units[0],
        units,
        recruitWave,
        recruitStats,
        count: units.length,
        remaining: units.length,
        elapsed: 0,
        nextSpawn: 0,
      });
      statistics(seat.state).sent += units.length;
    }
    seat.staging = [];
  }
}
export function freshWorld(seed = 1, capacity: LobbyCapacity = 4): WorldState {
  return {
    version: 1,
    seed: seed >>> 0,
    seats: worldIslands.slice(0, capacity).map((island) => ({
      slot: island.slot,
      owner: null,
      sequence: 0,
      cycles: 0,
      state: fresh(true),
    })),
    flights: [],
    nextFlight: 1,
    round: { phase: 'lobby', remaining: 0 },
  };
}
export function joinWorld(
  world: WorldState,
  owner: string,
  previous?: State,
  name?: string,
  picture?: string,
): WorldState {
  const existing = world.seats.find((seat) => seat.owner === owner);
  if (existing) {
    if (
      (!name || existing.name === name) &&
      (picture === undefined || existing.picture === picture)
    ) {
      return world;
    }
    const renamed: WorldState = JSON.parse(JSON.stringify(world));
    if (name) {
      renamed.seats[existing.slot].name = name;
    }
    if (picture !== undefined) {
      renamed.seats[existing.slot].picture = picture;
    }
    return renamed;
  }
  if (world.round && world.round.phase !== 'lobby') {
    return world;
  }
  const next: WorldState = JSON.parse(JSON.stringify(world));
  const seat = next.seats.find((seat) => !seat.owner);
  if (!seat) {
    return world;
  } // A fifth identity can spectate without taking ownership.
  seat.owner = owner;
  if (picture !== undefined) {
    seat.picture = picture;
  }
  if (name) {
    seat.name = name;
  }
  seat.state = world.round
    ? fresh(true, world.biome ? biomeDef(world.biome).campaign : undefined)
    : (previous ?? fresh());
  continueCampaign(seat);
  return next;
}
export function worldCommand(
  world: WorldState,
  owner: string,
  sequence: number,
  action: WorldAction,
): WorldState {
  return applyWorldCommand(JSON.parse(JSON.stringify(world)), owner, sequence, action);
}

/** For the scheduler's private working world. Public orders keep copy-on-write semantics. */
export function applyWorldCommand(
  next: WorldState,
  owner: string,
  sequence: number,
  action: WorldAction,
): WorldState {
  const seat = next.seats.find((seat) => seat.owner === owner);
  if (!seat) {
    throw Error('This world is full. You can watch, but do not own an island.');
  }
  if (seat.sequence !== sequence) {
    throw Error('Your island changed. Try the order again.');
  }
  if (action.type === 'speed-vote') {
    const speed = combatSpeed(next);
    if (!speed.available || seat.com || seat.state.phase === 'lost') {
      throw Error('Speed voting is not available for this captain yet.');
    }
    if (action.count !== 0 && action.count !== 1) {
      throw Error('Choose whether to speed up.');
    }
    const votes = (next.round!.speedVotes ?? []).filter((slot) => slot !== seat.slot);
    if (action.count === 1) {
      votes.push(seat.slot);
    }
    next.round!.speedVotes = votes;
    seat.sequence++;
    return next;
  }
  if (action.type === 'set-capacity') {
    if (next.round?.phase !== 'lobby') {
      throw Error('Player capacity can only change in the lobby.');
    }
    if (next.seats.find((s) => s.owner && !s.com)?.owner !== owner) {
      throw Error('Only the host can choose player capacity.');
    }
    if (!lobbyCapacities.some((capacity) => capacity === action.count)) {
      throw Error('Choose 4, 8 or 16 players.');
    }
    if (next.seats.slice(action.count).some((s) => s.owner)) {
      throw Error('Higher-numbered seats must be empty before reducing capacity.');
    }
    const added = freshWorld(next.seed, action.count as LobbyCapacity).seats.slice(
      next.seats.length,
    );
    for (const island of added) {
      island.state = fresh(true, next.biome ? biomeDef(next.biome).campaign : undefined);
    }
    next.seats = [...next.seats.slice(0, action.count), ...added];
    seat.sequence++;
    return next;
  }
  if (action.type === 'set-biome') {
    if (next.round?.phase !== 'lobby') {
      throw Error('Biomes can only change in the lobby.');
    }
    if (next.seats.find((s) => s.owner && !s.com)?.owner !== owner) {
      throw Error('Only the host can choose the biome.');
    }
    const biome = biomeDef(action.kind);
    next.biome = action.kind as BiomeId;
    for (const island of next.seats) {
      island.state.campaign = biome.campaign;
    }
    seat.sequence++;
    return next;
  }
  if (action.type === 'add-com' || action.type === 'add-coms' || action.type === 'remove-com') {
    if (!next.round || next.round.phase !== 'lobby') {
      throw Error('COM players can only change in the lobby.');
    }
    if (next.seats.find((s) => s.owner && !s.com)?.owner !== owner) {
      throw Error('Only the host can manage COM players.');
    }
    if (action.type !== 'remove-com') {
      const largeLobby = next.seats.length > 4;
      const count = action.type === 'add-coms' ? action.count : 1;
      if (action.type === 'add-coms' && (!largeLobby || !action.kind)) {
        throw Error('Choose a captain in a larger lobby to add a group.');
      }
      if (!Number.isInteger(count) || count < 1) {
        throw Error('Choose a positive whole number of captains.');
      }
      const emptySeats = next.seats.filter((s) => !s.owner);
      if (!emptySeats.length) {
        throw Error('All seats are occupied.');
      }
      if (count > emptySeats.length) {
        throw Error(`Only ${emptySeats.length} seats are open. Choose a smaller group.`);
      }
      const used = new Set(
        next.seats.filter((s) => s.com).map((s) => comCaptain(s.com?.captain, s.slot).id),
      );
      const captain = action.kind
        ? comCaptains.find((captain) => captain.id === action.kind)
        : (comCaptains.find((captain) => !used.has(captain.id)) ??
          (largeLobby ? comCaptains[emptySeats[0].slot % comCaptains.length] : undefined));
      if (!captain || (!largeLobby && used.has(captain.id))) {
        throw Error('Choose an available COM captain.');
      }
      for (const empty of emptySeats.slice(0, count)) {
        next.comSerial = (next.comSerial ?? 0) + 1;
        empty.owner = `com:${empty.slot}`;
        empty.name = largeLobby ? `${captain.name} · ${empty.slot + 1}` : captain.name;
        empty.com = {
          captain: captain.id,
          seed: ((next.seed ?? 1) ^ Math.imul(next.comSerial, 2654435761) ^ empty.slot) >>> 0,
          decisionIn: 0.5 + empty.slot * 0.4,
          raidIn: captain.raidSeconds / 2,
        };
        empty.state = fresh(true, next.biome ? biomeDef(next.biome).campaign : undefined);
      }
    } else {
      const target = next.seats.find((s) => s.slot === action.target);
      if (!target?.com) {
        throw Error('Choose a COM player to remove.');
      }
      next.seats[target.slot] = freshWorld(next.seed, next.seats.length as LobbyCapacity).seats[
        target.slot
      ];
      next.seats[target.slot].state = fresh(
        true,
        next.biome ? biomeDef(next.biome).campaign : undefined,
      );
    }
    seat.sequence++;
    return next;
  }
  if (action.type === 'begin') {
    if (!next.round || next.round.phase !== 'lobby') {
      throw Error('Match already started.');
    }
    if (next.seats.find((s) => s.owner)?.owner !== owner) {
      throw Error('Only the host can start.');
    }
    if (next.seats.filter((s) => s.owner).length < 2) {
      throw Error('Wait for at least two players.');
    }
    beginDraft(next, worldBalance.openingDraftSeconds);
    seat.sequence++;
    return next;
  }
  if (next.round) {
    if (next.round.phase === 'lobby' || next.round.phase === 'finished') {
      throw Error('Match is not active.');
    }
    if (action.type === 'start' || action.type === 'restart') {
      throw Error('Waves start together automatically.');
    }
    if (action.type === 'expand' && next.round.phase !== 'draft') {
      throw Error('Drafting has ended.');
    }
  }
  if (action.type === 'send') {
    if (!recruitableUnits.some((unit) => unit.id === action.kind)) {
      throw Error('Only the eight recruitable soldiers can be sent.');
    }
    const opponent = next.seats.find((candidate) => candidate.slot === action.target);
    const definition = expeditions.find((def) => def.unit === action.kind);
    if (!opponent?.owner || opponent.slot === seat.slot || opponent.state.phase === 'lost') {
      throw Error('Choose another occupied, surviving island.');
    }
    if (seat.state.phase === 'lost') {
      throw Error('Rebuild your keep before sending an expedition.');
    }
    if (
      !definition ||
      !Number.isInteger(action.count) ||
      action.count < 1 ||
      action.count > worldBalance.maxFlightUnits
    ) {
      throw Error(`Choose a valid unit and 1–${worldBalance.maxFlightUnits} passengers.`);
    }
    if (next.round) {
      if (action.count > stagingCapacity(next, seat, opponent.slot)) {
        throw Error('No staging capacity for this opponent.');
      }
    } else {
      if (
        next.flights.filter((flight) => flight.from === seat.slot).length >=
        worldBalance.maxFlightsPerCaptain
      ) {
        throw Error('All three airships are already in flight.');
      }
      const inbound = next.flights
        .filter((flight) => flight.to === opponent.slot)
        .reduce((sum, flight) => sum + flight.remaining, 0);
      if (inbound + opponent.state.enemies.length + action.count > worldBalance.maxIncomingUnits) {
        throw Error('That island already has too many incoming units.');
      }
    }
    const cost = definition.meatCost * action.count;
    if (seat.state.meat < cost) {
      throw Error('Not enough meat for this expedition.');
    }
    seat.state.meat -= cost;
    statistics(seat.state).meatSpent += cost;
    if (next.round) {
      seat.staging ??= [];
      for (let i = 0; i < action.count; i++) {
        seat.staging.push({
          unit: definition.unit,
          target: opponent.slot,
          cost: definition.meatCost,
        });
      }
    } else {
      statistics(seat.state).sent += action.count;
      next.flights.push({
        id: next.nextFlight++,
        from: seat.slot,
        to: opponent.slot,
        unit: definition.unit,
        count: action.count,
        remaining: action.count,
        elapsed: 0,
        nextSpawn: 0,
      });
    }
  } else {
    if (action.type === 'recruit') {
      throw Error('Choose an opponent in Recruit to send an expedition.');
    }
    if (
      action.type === 'restart' &&
      next.flights.some((flight) => flight.to === seat.slot || flight.from === seat.slot)
    ) {
      throw Error('Wait until your airships have resolved before rebuilding.');
    }
    seat.state = command(seat.state, action);
  }
  seat.sequence++;
  return next;
}
function continueCampaign(seat: WorldSeat) {
  if (seat.state.phase !== 'won') {
    return;
  }
  seat.cycles++;
  seat.state.wave = 0;
  seat.state.phase = expansionCells(seat.state).length ? 'draft' : 'prepare';
  seat.state.offers = seat.state.phase === 'draft' ? draftOffers(seat.state) : [];
}
function finishMatch(world: WorldState, waveLimitReached = false) {
  world.round = {
    phase: 'finished',
    remaining: 0,
    waveLimitReached: waveLimitReached || undefined,
  };
  world.flights = [];
  for (const seat of world.seats) {
    seat.staging = [];
  }
}

function reachedWaveLimit(seat: WorldSeat): boolean {
  const completed = seat.cycles * campaignWaves(seat.state.campaign).length + seat.state.wave;
  return completed >= worldBalance.matchWaves;
}

/** Advance every occupied island, including unattended defenses, with one authoritative clock. */
export function stepWorld(world: WorldState): boolean {
  if (world.round?.phase === 'lobby' || world.round?.phase === 'finished') {
    return false;
  }
  // Saves from the looping campaign may already be past the final wave.
  if (
    world.round &&
    world.seats.some(
      (seat) =>
        seat.owner && seat.state.phase !== 'lost' && seat.cycles > 0 && reachedWaveLimit(seat),
    )
  ) {
    finishMatch(world, true);
    return true;
  }
  let changed = false;
  for (const seat of world.seats) {
    changed = migrateMages(seat.state) || changed;
  }
  for (const flight of world.flights) {
    changed = true;
    flight.elapsed += balance.tickSeconds;
    const destination = world.seats[flight.to];
    if (!destination?.owner || destination.state.phase === 'lost') {
      flight.remaining = 0;
      continue;
    }
    if (flight.elapsed < worldBalance.flightSeconds) {
      continue;
    }
    flight.nextSpawn -= balance.tickSeconds;
    if (flight.nextSpawn > 0 || flight.remaining <= 0) {
      continue;
    }
    const kind = flight.units?.[flight.count - flight.remaining] ?? flight.unit;
    const definition = unitDef(kind);
    const scaled = flight.recruitStats?.[kind];
    const expedition = expeditions.find((def) => def.unit === kind)!;
    destination.state.enemies.push({
      id: destination.state.nextId++,
      kind: definition.id,
      captainSlot: flight.from,
      ability: recruitAbility(kind, scaled?.health ?? definition.health),
      progress: 0,
      health: scaled?.health ?? definition.health,
      maxHealth: scaled?.health ?? definition.health,
      ...(scaled ? { raidSpeed: scaled.speed } : {}),
      cooldown: 0,
      reward: expedition.bounty,
      leak: expedition.keepDamage,
    });
    const origin = world.seats[flight.from];
    if (origin) {
      statistics(origin.state).landed++;
    }
    flight.remaining--;
    flight.nextSpawn += worldBalance.landingInterval;
  }
  world.flights = world.flights.filter((flight) => flight.remaining > 0);
  for (const seat of world.seats) {
    if (!seat.owner || seat.state.phase === 'lost') {
      continue;
    }
    if (
      world.round &&
      seat.state.phase !== 'prepare' &&
      seat.state.phase !== 'combat' &&
      !seat.state.enemies.length &&
      !seat.state.projectiles.length
    ) {
      statistics(seat.state).seconds += balance.tickSeconds;
    }
    if (seat.state.impacts.length) {
      seat.state.impacts = [];
      changed = true;
    }
    if (
      (!!world.round && seat.state.phase === 'prepare') ||
      seat.state.phase === 'combat' ||
      seat.state.enemies.length ||
      seat.state.projectiles.length
    ) {
      step(
        seat.state,
        true,
        (enemy, damage) => {
          if (enemy.captainSlot === undefined) {
            return;
          }
          const origin = world.seats[enemy.captainSlot];
          if (origin) {
            statistics(origin.state).raidLeaks++;
            statistics(origin.state).raidDamage += damage;
          }
        },
        !world.round,
      );
      if (!world.round) {
        continueCampaign(seat);
      }
      changed = true;
    }
  }
  if (world.round) {
    const active = world.seats.filter((s) => s.owner && s.state.phase !== 'lost');
    if (active.length <= 1 || !active.some((seat) => !seat.com)) {
      finishMatch(world);
      return true;
    }
    if (world.round.phase === 'combat') {
      if (
        active.every((s) => !s.state.queue.length) &&
        !world.flights.length &&
        active.every((s) => !s.state.enemies.length)
      ) {
        for (const seat of active) {
          // Older snapshots may already have completed this island's wave.
          if (seat.state.phase === 'combat') {
            finishWave(seat.state);
          }
        }
        if (active.some(reachedWaveLimit)) {
          finishMatch(world, true);
          return true;
        }
        for (const seat of active) {
          continueCampaign(seat);
        }
        beginDraft(world);
      }
    } else {
      if (world.round.phase === 'draft') {
        world.round.remaining = Math.max(0, world.round.remaining - balance.tickSeconds);
        if (world.round.remaining > 0.000001) {
          return true;
        }
      }
      for (const seat of active) {
        if (seat.state.phase === 'draft') {
          const cell = expansionCells(seat.state)[0];
          const kind = seat.state.offers[0];
          if (cell && kind) {
            seat.state = command(seat.state, { type: 'expand', kind, ...cell });
          } else {
            seat.state.phase = 'prepare';
            seat.state.offers = [];
          }
        }
        seat.state = command(seat.state, { type: 'start' });
      }
      dispatchStaged(world);
      world.round = { phase: 'combat', remaining: 0 };
    }
    return true;
  }
  return changed;
}
function beginDraft(world: WorldState, seconds: number = worldBalance.draftSeconds) {
  world.round = { phase: 'draft', remaining: seconds };
  for (const seat of world.seats) {
    if (!seat.owner || seat.state.phase === 'lost') {
      continue;
    }
    seat.state.phase = expansionCells(seat.state).length ? 'draft' : 'prepare';
    if (seat.state.phase === 'draft' && !seat.state.offers.length) {
      seat.state.offers = draftOffers(seat.state);
    }
  }
}
