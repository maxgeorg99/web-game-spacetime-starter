import { balance, unitDef } from '../config';
import {
  districtWidth,
  sides,
  teamMap,
  teamSizes,
  teamBalance,
  rescueSquads,
  type RescueSquad,
  type Side,
} from '../config/teams';
import type { Fighter, State } from './model';
import type { WorldSeat, WorldState } from './world';

export function sameIsland(world: WorldState, a: number, b: number) {
  return a === b || (!!world.teams?.[a] && world.teams[a] === world.teams[b]);
}
export function living(seat: WorldSeat | undefined): boolean {
  return !!seat?.owner && seat.state.phase !== 'lost';
}
export function canRaid(world: WorldState, from: number, to: number) {
  return !sameIsland(world, from, to) && living(world.seats[to]);
}
export function canDefend(world: WorldState, from: number, to: number) {
  return !!world.seats[from]?.owner && sameIsland(world, from, to) && living(world.seats[to]);
}
export function teamMembers(world: WorldState, side: Side) {
  return world.seats.filter((seat) => world.teams?.[seat.slot] === side);
}
export function teamScore(world: WorldState, side: Side) {
  return teamMembers(world, side).reduce(
    (hp, seat) => hp + (living(seat) ? seat.state.lives : 0),
    0,
  );
}
export interface TeamResult {
  size: number;
  side: Side;
  A: number;
  B: number;
}
export function teamResult(world: WorldState, slot: number): TeamResult | undefined {
  if (!world.teams?.[slot]) {
    return;
  }
  return {
    size: world.seats.length / 2,
    side: world.teams[slot],
    A: teamScore(world, 'A'),
    B: teamScore(world, 'B'),
  };
}
export function teamOutcome({ side, A, B }: TeamResult) {
  const delta = side === 'A' ? A - B : B - A;
  return delta > 0 ? 'victory' : delta < 0 ? 'defeat' : 'draw';
}
export function validTeamResult(team: TeamResult, outcome: string) {
  return (
    !!team &&
    sides.includes(team.side) &&
    teamSizes.some((n) => n === team.size) &&
    [team.A, team.B].every(
      (hp) => Number.isInteger(hp) && hp >= 0 && hp <= team.size * balance.keepHealth,
    ) &&
    teamOutcome(team) === outcome
  );
}
/** A seat stays playable when its own keep falls. The team still needs its income and votes. */
export function activeCaptain(world: WorldState, seat: WorldSeat | undefined) {
  return (
    !!seat?.owner &&
    (seat.state.phase !== 'lost' ||
      (!!world.teams && world.seats.some((other) => canDefend(world, seat.slot, other.slot))))
  );
}
export function homeDefense(world: WorldState, seat: WorldSeat) {
  if (living(seat)) {
    return seat;
  }
  return world.seats.find((other) => canDefend(world, seat.slot, other.slot));
}
export function validTeamCapacity(count: number) {
  return teamSizes.some((size) => size * 2 === count);
}
export function readyToStart(world: WorldState) {
  if (!world.teams) {
    return world.seats.filter((s) => s.owner).length >= 2;
  }
  return (
    validTeamCapacity(world.seats.length) &&
    world.teams.length === world.seats.length &&
    world.seats.every((s) => s.owner) &&
    sides.every((side) => teamMembers(world, side).length === world.seats.length / 2)
  );
}

/** Keep all team paths, tiles and projectiles in one grid, including in the saved snapshot. */
export function setDistrict(state: State, slot: number, index: number, size: number) {
  const x = index * districtWidth - Math.floor(((size - 1) * districtWidth) / 2);
  state.district = { slot, x };
  state.tiles = [];
  for (let y = teamMap.entrance; y <= teamMap.keep; y++) {
    for (let dx = -teamMap.halfWidth; dx <= teamMap.halfWidth; dx++) {
      state.tiles.push({ x: x + dx, y, kind: 'meadow' });
    }
  }
  state.path = teamMap.road.map(([dx, y]) => ({ x: x + dx, y }));
  state.expansions = 0;
}
export function underPressure(state: State) {
  return state.enemies.some((e) => nearKeep(state, e));
}
function nearKeep(state: State, enemy: Fighter) {
  return (
    enemy.health > 0 &&
    (state.path?.length ?? 0) - 1 - enemy.progress <= teamBalance.rescue.warningDistance
  );
}
/** Older clients omit the choice or send the transport's empty string. */
export function rescueSquad(kind = '') {
  const squad = rescueSquads.find((option) => option.unit === (kind === '' ? 'archer' : kind));
  if (!squad) {
    throw Error('Unknown reinforcement squad.');
  }
  return squad;
}

export function fighterDef(fighter: Fighter) {
  const def = unitDef(fighter.kind);
  return fighter.rescue ? { ...def, ...rescueSquad(fighter.kind).attack } : def;
}

export function rescueOptions(world: WorldState): readonly RescueSquad[] {
  return world.supportsRescueChoices ? rescueSquads : [rescueSquads[0]];
}

export function rescueBlocked(
  world: WorldState,
  from: number,
  to: number,
  wave: number,
  squad: RescueSquad,
) {
  const captain = world.seats[from];
  const lane = world.seats[to];
  if (!world.teams || from === to || !canDefend(world, from, to)) {
    return 'ally';
  }
  if (world.round?.phase !== 'combat' || lane.state.wave + 1 !== wave) {
    return 'combat';
  }
  if (world.round.rescues?.some((r) => r.from === from)) {
    return 'sent';
  }
  if (world.round.rescues?.some((r) => r.to === to)) {
    return 'received';
  }
  if (
    !lane.state.enemies.length &&
    !lane.state.queue.length &&
    !world.flights.some((f) => f.to === to)
  ) {
    return 'clear';
  }
  if (captain.state.meat < squad.cost) {
    return 'meat';
  }
  if (lane.state.recruits.length + squad.count > balance.maxRecruits) {
    return 'full';
  }
}

/** Prioritize keeps that can still receive a squad, then imminent leaks and low HP.
 * A fallen captain's wave freezes, so use each defending road's current wave. */
export function rescueTarget(world: WorldState, from: number, selected?: number) {
  const targets = world.seats
    .filter((seat) => seat.slot !== from && canDefend(world, from, seat.slot))
    .sort(
      (a, b) =>
        Number(underPressure(b.state)) - Number(underPressure(a.state)) ||
        a.state.lives - b.state.lives ||
        a.slot - b.slot,
    );
  return (
    targets.find((seat) => seat.slot === selected) ??
    targets.find((seat) =>
      rescueOptions(world).some(
        (squad) => !rescueBlocked(world, from, seat.slot, seat.state.wave + 1, squad),
      ),
    ) ??
    targets[0]
  );
}

export function comRescue(world: WorldState, from: number, lane: WorldSeat) {
  const nearby = lane.state.enemies.filter((enemy) => nearKeep(lane.state, enemy)).length;
  if (!nearby) {
    return;
  }
  const choices = rescueOptions(world).filter(
    (squad) => !rescueBlocked(world, from, lane.slot, lane.state.wave + 1, squad),
  );
  // Hold a pack at the keep. Prefer ranged fire against isolated threats.
  return choices.find((squad) => squad.unit === (nearby > 1 ? 'warrior' : 'archer')) ?? choices[0];
}
