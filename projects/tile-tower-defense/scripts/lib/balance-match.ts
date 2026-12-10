import { balance } from '../../shared/config';
import type { BiomeId } from '../../shared/config/biomes';
import { comCaptain, comCaptains, type ComCaptainId } from '../../shared/config/com';
import { stepComs } from '../../shared/game/com';
import { pathFor } from '../../shared/game/paths';
import { advanceWorld } from '../../shared/game/world-clock';
import { freshWorld, joinWorld, worldCommand, type WorldAction } from '../../shared/game/world';
import type { WorldSeat, WorldState } from '../../shared/game/world';

export const modes = ['defense', 'free-for-all', 'delayed-opening'] as const;
export type MatchMode = (typeof modes)[number];
export type MatchEnd = 'wave-limit' | 'match-finished' | 'tick-limit';
const delayedOpeningSeconds = 22;

function snapshot(seat: WorldSeat) {
  const state = seat.state;
  return {
    hp: state.lives,
    gold: state.gold,
    meat: state.meat,
    roadCells: pathFor(state).length,
    towers: state.towers.map(({ kind, x, y, ranks }) => ({ kind, x, y, ranks: { ...ranks } })),
    stats: structuredClone(state.statistics!),
  };
}

interface SeatResult {
  slot: number;
  captain: ComCaptainId;
  host: boolean;
  eliminatedOn: number | null;
  waves: { wave: number; start: ReturnType<typeof snapshot>; end?: ReturnType<typeof snapshot> }[];
  final: ReturnType<typeof snapshot>;
}

export function simulateMatch(seed: number, biome: BiomeId, mode: MatchMode, maxWaves: number) {
  const host = 'benchmark-host';
  let world = joinWorld(freshWorld(seed), host);
  const order = (action: WorldAction) => {
    world = worldCommand(world, host, world.seats[0].sequence, action);
  };
  order({ type: 'set-biome', kind: biome });
  // Rotate starting seats across seeds while keeping the two modes paired.
  for (let i = 0; i < comCaptains.length; i++) {
    order({ type: 'add-com', kind: comCaptains[(i + seed) % comCaptains.length].id });
  }
  order({ type: 'begin' });

  const hostCaptain = comCaptains[seed % comCaptains.length];
  let hostAgent: NonNullable<WorldSeat['com']> = {
    captain: hostCaptain.id,
    seed: (seed ^ 0x9e3779b9) >>> 0,
    decisionIn: 0.5,
    raidIn: hostCaptain.raidSeconds / 2,
  };
  let ticks = 0;
  const runComs = (state: WorldState) => {
    if (mode === 'delayed-opening' && ticks * balance.tickSeconds < delayedOpeningSeconds) {
      return stepComs(state);
    }
    // The host uses the same policy and cadence, but still counts as a human for
    // the production match-ending rule. Commands may replace the seat objects.
    state.seats[0].com = hostAgent;
    try {
      return stepComs(state, mode !== 'defense');
    } finally {
      hostAgent = state.seats[0].com!;
      delete state.seats[0].com;
    }
  };

  const players: SeatResult[] = world.seats.map((seat) => ({
    slot: seat.slot,
    captain: seat.slot === 0 ? hostCaptain.id : comCaptain(seat.com?.captain, seat.slot).id,
    host: seat.slot === 0,
    eliminatedOn: null,
    waves: [],
    final: snapshot(seat),
  }));

  let wave = 0;
  let end: MatchEnd = 'tick-limit';
  const maxTicks = Math.ceil((maxWaves * 300) / balance.tickSeconds);
  while (ticks < maxTicks) {
    const previousPhase = world.round!.phase;
    advanceWorld(world, runComs);
    ticks++;
    const phase = world.round!.phase;
    if (phase === 'combat' && previousPhase !== 'combat') {
      wave++;
      for (const seat of world.seats) {
        if (seat.state.phase !== 'lost') {
          players[seat.slot].waves.push({ wave, start: snapshot(seat) });
        }
      }
    }
    for (const seat of world.seats) {
      const player = players[seat.slot];
      if (seat.state.phase === 'lost') {
        player.eliminatedOn ??= wave;
      }
      if (previousPhase === 'combat' && phase !== 'combat') {
        const checkpoint = player.waves.at(-1);
        if (checkpoint?.wave === wave) {
          checkpoint.end = snapshot(seat);
        }
      }
    }
    if (phase === 'finished') {
      end = 'match-finished';
      break;
    }
    if (phase === 'draft' && wave >= maxWaves) {
      end = 'wave-limit';
      break;
    }
  }

  for (const seat of world.seats) {
    players[seat.slot].final = snapshot(seat);
  }
  return { seed, biome, mode, end, ticks, wave, players };
}
export type MatchResult = ReturnType<typeof simulateMatch>;
