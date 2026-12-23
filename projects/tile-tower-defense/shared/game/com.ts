import { activeCaptain, canDefend, canRaid, comRescue } from './teams';
import { recruitmentCells } from './recruitment';
import { campaignWaves } from '../config/campaigns';
import { balance, towers, tileDef, treeDef } from '../config';
import { recruitableUnits } from '../config/bevy-units';
import { comBalance, comCaptain } from '../config/com';
import { worldBalance } from '../config/world';
import { entranceProtection } from './unit-balance';
import { pathFor } from './paths';
import {
  distance,
  effectiveStats,
  expansionCells,
  onRoad,
  placementEffect,
  sameCell,
  upgradeFailure,
} from './rules';
import {
  stagingCapacity,
  applyWorldCommand,
  type WorldAction,
  type WorldSeat,
  type WorldState,
} from './world';

/** Integer-only mixing; the saved seed is the sole source of variation. No Math.random. */
export function nextComSeed(seed: number): number {
  return (Math.imul(seed, 1664525) + 1013904223) >>> 0;
}
function roll(seed: number, salt: number): number {
  let value = (seed ^ Math.imul(salt + 1, 2654435761)) >>> 0;
  value = Math.imul(value ^ (value >>> 16), 2246822507);
  value = Math.imul(value ^ (value >>> 13), 3266489909);
  return ((value ^ (value >>> 16)) >>> 0) / 4294967296;
}
function pick<T>(choices: { value: T; score: number }[], seed: number): T | undefined {
  // Restrict variation to useful candidates; personality weights still dominate preferences.
  return choices
    .map((choice, i) => ({
      ...choice,
      rank: choice.score * (1 - comBalance.variation / 2 + roll(seed, i) * comBalance.variation),
    }))
    .filter((choice) => choice.score > 0)
    .sort((a, b) => b.rank - a.rank)[0]?.value;
}

/** Read-only policy. The scheduler persists seed advancement after each decision. */
export function chooseComAction(
  world: WorldState,
  seat: WorldSeat,
  allowRaids = true,
  defenses?: readonly { towers: number; lives: number }[],
): WorldAction | undefined {
  const home = seat.state;
  const phase = world.round?.phase;
  if (!seat.com || !activeCaptain(world, seat) || home.phase === 'won') {
    return;
  }
  if (!phase || phase === 'lobby' || phase === 'finished') {
    return;
  }
  const profile = comCaptain(seat.com.captain, seat.slot);
  let defend = seat;
  if (world.teams) {
    const allies = world.seats
      .filter((s) => s.slot !== seat.slot && canDefend(world, seat.slot, s.slot))
      .sort((a, b) => a.state.lives - b.state.lives || a.slot - b.slot);
    if (phase === 'combat') {
      for (const ally of allies) {
        const squad = comRescue(world, seat.slot, ally);
        if (squad) {
          return {
            type: 'reinforce',
            kind: squad.unit,
            target: ally.slot,
            count: ally.state.wave + 1,
          };
        }
      }
    }
    const weak = allies[0];
    if (
      weak &&
      (home.phase === 'lost' ||
        (home.phase !== 'draft' &&
          home.towers.length >= profile.initialTowers &&
          weak.state.lives < home.lives &&
          weak.state.towers.length < home.towers.length))
    ) {
      defend = weak;
    }
  }
  const district = world.teams ? { target: defend.slot } : {};
  const s = defend === seat ? home : { ...defend.state, gold: home.gold, meat: home.meat };
  const seed = seat.com.seed ?? seat.slot + 1;
  const threatened =
    s.lives / balance.keepHealth < comBalance.responseHealth ||
    world.flights.some((flight) => flight.to === defend.slot);
  if (phase === 'draft' && defend === seat && s.phase === 'draft') {
    const expansion = pick(
      expansionCells(s).flatMap((cell) =>
        s.offers.map((kind) => {
          const effect = placementEffect(s, kind, cell);
          return {
            value: { type: 'expand' as const, kind, ...cell },
            score:
              1 +
              effect.gold * profile.goldWeight +
              effect.meat * profile.meatWeight +
              effect.healing * profile.healingWeight * (threatened ? 2 : 1) +
              (effect.towers + effect.hastened) * (profile.id === 'mara' ? 8 : 2),
          };
        }),
      ),
      seed,
    );
    if (expansion) {
      return expansion;
    }
  }
  const raid = (): WorldAction | undefined => {
    if (!allowRaids || seat.com!.raidIn > 0.000001) {
      return;
    }
    // Give new players time to finish their first defenses before massed raids.
    const opening = !seat.cycles && !s.wave && phase === 'draft';
    const remaining = opening
      ? comBalance.openingRaidLimit - (seat.staging?.length ?? 0)
      : worldBalance.maxFlightUnits;
    if (remaining <= 0) {
      return;
    }
    const opponents = world.seats.filter((other) => canRaid(world, seat.slot, other.slot));
    const units = recruitableUnits.filter((unit) => unit.meatCost <= s.meat);
    const unit = pick(
      units.map((unit) => ({
        value: unit,
        score: (profile.units as readonly string[]).includes(unit.id) ? 2 : 1,
      })),
      nextComSeed(seed),
    );
    if (!unit) {
      return;
    }
    const choices = opponents.map((opponent) => {
      const defense = defenses?.[opponent.slot];
      const lives = defense?.lives ?? opponent.state.lives;
      const towers = defense?.towers ?? opponent.state.towers.length;
      const capacity = stagingCapacity(world, seat, opponent.slot);
      const batch = Math.max(1, profile.raidPassengers - Math.floor(roll(seed, 99) * 2));
      const count = Math.min(batch, remaining, capacity, Math.floor(s.meat / unit.meatCost));
      const retaliation = world.flights.some(
        (flight) => flight.from === opponent.slot && flight.to === seat.slot,
      )
        ? 1.4
        : 1;
      return {
        value: { type: 'send' as const, target: opponent.slot, kind: unit.id, count },
        score:
          count > 0
            ? (retaliation * (1 + profile.targetWeakness * (1 - lives / balance.keepHealth))) /
              (1 + towers * 0.12)
            : 0,
      };
    });
    return pick(choices, nextComSeed(nextComSeed(seed)));
  };
  if (profile.attackFirst && !threatened && s.towers.length > 0) {
    const action = raid();
    if (action) {
      return action;
    }
  }
  const desired =
    profile.initialTowers +
    Math.floor((s.wave + seat.cycles * campaignWaves(s.campaign).length) / profile.wavesPerTower) +
    (threatened ? 1 : 0);
  if (
    s.towers.length < desired ||
    s.gold >= comBalance.surplusCostFactor * Math.max(...towers.map((t) => t.cost))
  ) {
    const path = pathFor(s);
    const ranges = s.towers.map((tower) => effectiveStats(tower, s).range);
    const weights = path.map((p, index) => {
      const coverage = s.towers.filter((tower, i) => distance(tower, p) <= ranges[i]).length;
      return (s.path ? 1 - entranceProtection(index) : 1) / (1 + coverage);
    });
    const reserved = recruitmentCells(s);
    const cells = s.tiles.filter(
      (tile) =>
        tileDef(tile.kind).buildable &&
        !reserved.some((point) => sameCell(point, tile)) &&
        !onRoad(tile, s) &&
        !s.towers.some((tower) => sameCell(tile, tower)),
    );
    // After the signature opener, value crowd control against clustered arrivals.
    const needsSplash = s.towers.length > 0 && !s.towers.some((t) => t.kind === 'catapult');
    const choices = towers
      .filter(
        (def) => def.cost <= s.gold || (s.towers.length > 1 && !threatened && s.phase === 'combat'),
      )
      .flatMap((def) => {
        const repeats = s.towers.filter((tower) => tower.kind === def.id).length;
        const preference =
          (profile.towerWeights[def.id] / (1 + comBalance.repeatPenalty * repeats)) *
          (needsSplash && def.splash ? comBalance.firstSplashWeight : 1);
        return cells.map((cell) => {
          const stats = effectiveStats({ ...cell, kind: def.id, ranks: {} }, s);
          const coverageScore = path.reduce(
            (sum, p, i) => sum + (distance(cell, p) <= stats.range ? weights[i] : 0),
            0,
          );
          return {
            value: { type: 'build' as const, kind: def.id, x: cell.x, y: cell.y, ...district },
            score: ((coverageScore * stats.damage) / stats.cooldown / def.cost) * preference,
          };
        });
      });
    const action = pick(choices, seed);
    if (action) {
      return towers.find((t) => t.id === action.kind)!.cost <= s.gold ? action : raid();
    }
  }
  const upgrades = s.towers
    .filter((tower) => !world.teams || tower.builder === seat.slot)
    .flatMap((tower) =>
      treeDef(tower.kind)
        .nodes.filter((node) => !upgradeFailure(s, tower, node.id))
        .map((node) => ({
          value: { type: 'upgrade' as const, tower: tower.id, node: node.id, ...district },
          score:
            (node.branch === profile.upgradeBranch ? comBalance.preferredBranch : 1) *
            (node.stat === 'damage' || node.stat === 'splash'
              ? comBalance.damageWeight
              : node.stat === 'attackSpeed'
                ? comBalance.speedWeight
                : 1) *
            (tower.kind === 'catapult' || tower.kind === 'holy' ? comBalance.splashTowerWeight : 1),
        })),
    );
  const upgrade = pick(upgrades, seed);
  if (upgrade) {
    return upgrade;
  }
  return raid();
}

/** Saved timers and seeds continue identically after serialization or a server restart. */
export function stepComs(world: WorldState, allowRaids = true): boolean {
  let changed = false;
  // Upgrade old generic COM saves in place, including lobbies. Preserve their economies.
  for (const seat of world.seats) {
    if (seat.com && (!seat.com.captain || seat.com.seed === undefined)) {
      const profile = comCaptain(seat.com.captain, seat.slot);
      seat.com.captain = profile.id;
      seat.com.seed ??= ((world.seed ?? 1) ^ Math.imul(seat.slot + 1, 2654435761)) >>> 0;
      seat.name = profile.name;
      changed = true;
    }
  }
  if (!world.round || ['lobby', 'finished'].includes(world.round.phase)) {
    return changed;
  }
  // Both teams see the same defenses before this tick's builds or relic healing.
  // Within a team, keep resolving purchases in order to respect contested cells and rescue limits.
  const defenses = world.teams
    ? world.seats.map(({ state }) => ({ towers: state.towers.length, lives: state.lives }))
    : undefined;
  for (const slot of world.seats
    .filter((seat) => seat.com && activeCaptain(world, seat))
    .map((seat) => seat.slot)) {
    const seat = world.seats[slot];
    const agent = seat.com!;
    const profile = comCaptain(agent.captain, slot);
    agent.decisionIn = Math.max(0, agent.decisionIn - balance.tickSeconds);
    agent.raidIn = Math.max(0, agent.raidIn - balance.tickSeconds);
    changed = true;
    if (agent.decisionIn > 0.000001) {
      continue;
    }
    const action = chooseComAction(world, seat, allowRaids, defenses);
    agent.seed = nextComSeed(agent.seed!);
    agent.decisionIn = profile.decisionSeconds * (0.75 + roll(agent.seed, 101) * 0.5);
    if (!action) {
      continue;
    }
    applyWorldCommand(world, seat.owner!, seat.sequence, action);
    if (action.type === 'send') {
      agent.raidIn = profile.raidSeconds * (0.75 + roll(agent.seed, 102) * 0.5);
    }
  }
  return changed;
}
