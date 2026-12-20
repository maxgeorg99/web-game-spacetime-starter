import { recruitableUnits } from '../shared/config/bevy-units';
import { worldBalance } from '../shared/config/world';
import { stepComs } from '../shared/game/com';
import { biomeIds, type BiomeId } from '../shared/config/biomes';
import { comCaptains } from '../shared/config/com';
import { teamSizes } from '../shared/config/teams';
import {
  applyWorldCommand,
  freshWorld,
  joinWorld,
  stagingCapacity,
  worldCommand,
  type WorldAction,
} from '../shared/game/world';
import { advanceWorld } from '../shared/game/world-clock';
import { teamResult } from '../shared/game/teams';

/** Rotate the same two rosters through both starting sides. No client, cheats or timers. */
function prepare(size: number, biome: BiomeId, seed: number, reverse: boolean) {
  let world = joinWorld(freshWorld(seed), 'host');
  const order = (action: WorldAction) => {
    world = worldCommand(world, 'host', world.seats[0].sequence, action);
  };
  order({ type: 'set-mode', kind: 'coop', count: size * 2 });
  order({ type: 'set-biome', kind: biome });
  order({ type: 'fill-coms' });
  order({ type: 'begin' });
  for (const seat of world.seats) {
    const index = (seat.slot + (reverse ? size : 0)) % (size * 2);
    const profile = comCaptains[(index + seed) % comCaptains.length];
    seat.com = {
      captain: profile.id,
      seed: (seed ^ Math.imul(index + 1, 2654435761)) >>> 0,
      decisionIn: 0.5 + (index % size) * 0.4,
      raidIn: profile.raidSeconds / 2,
    };
  }
  return world;
}

/** Spend each attacker's starting meat on the same unit, either on one road or
 * spread across the island. Let ordinary COMs defend and reinforce for wave one. */
function opening(
  size: number,
  biome: BiomeId,
  seed: number,
  unit: (typeof recruitableUnits)[number],
  focus: boolean,
) {
  const world = prepare(size, biome, seed, false);
  const defenders = world.seats.slice(size);
  let dispatched = 0;
  for (const seat of world.seats.slice(0, size)) {
    const target = defenders[focus ? 0 : seat.slot].slot;
    const count = Math.min(
      worldBalance.maxFlightUnits,
      stagingCapacity(world, seat, target),
      Math.floor(seat.state.meat / unit.meatCost),
    );
    if (count > 0) {
      applyWorldCommand(world, seat.owner!, seat.sequence, {
        type: 'send',
        kind: unit.id,
        count,
        target,
      });
      dispatched += count;
    }
  }
  for (let tick = 0; world.seats[0].state.wave === 0 && world.round?.phase !== 'finished'; tick++) {
    if (tick >= 2000) {
      throw Error('Opening stalled');
    }
    advanceWorld(world, (w) => stepComs(w, false));
  }
  return {
    size,
    biome,
    seed,
    unit: unit.id,
    focus,
    dispatched,
    targetHP: defenders[0].state.lives,
    lost: defenders.filter((s) => !s.state.lives).length,
    damage: defenders.reduce((sum, s) => sum + (s.state.statistics?.keepDamage ?? 0), 0),
    rescues: defenders.reduce((sum, s) => sum + (s.state.statistics?.rescues ?? 0), 0),
  };
}

function simulate(size: number, biome: BiomeId, seed: number, reverse: boolean) {
  const world = prepare(size, biome, seed, reverse);
  let firstLoss = 0,
    maxBytes = 0,
    ticks = 0;
  const durations: number[] = [];
  while (world.round?.phase !== 'finished') {
    if (++ticks > 60000) {
      throw Error('Match did not finish');
    }
    const wave = world.seats[0].state.wave + 1;
    const start = performance.now();
    advanceWorld(world);
    durations.push(performance.now() - start);
    if (ticks % 100 === 0) {
      maxBytes = Math.max(maxBytes, Buffer.byteLength(JSON.stringify(world)));
    }
    if (!firstLoss && world.seats.some((s) => !s.state.lives)) {
      firstLoss = wave;
    }
  }
  durations.sort((a, b) => a - b);
  const sum = (key: 'rescues' | 'raidDamage' | 'sent') =>
    world.seats.reduce((n, s) => n + (s.state.statistics?.[key] ?? 0), 0);
  const { A, B } = teamResult(world, 0)!;
  return {
    size,
    biome,
    seed,
    reverse,
    A,
    B,
    firstLoss,
    wave: world.seats[0].state.wave,
    ticks,
    sent: sum('sent'),
    rescues: sum('rescues'),
    raidDamage: sum('raidDamage'),
    peakSampleBytes: maxBytes,
    p99ms: +durations[Math.floor(durations.length * 0.99)].toFixed(3),
  };
}
const seeds = Number(process.argv[2] ?? 1);
if (!Number.isInteger(seeds) || seeds < 1) {
  throw Error('Choose a positive seed count.');
}
for (const seed of Array.from({ length: seeds }, (_, i) => i + 1)) {
  for (const size of teamSizes) {
    for (const biome of biomeIds) {
      if (process.argv[3] === 'opening') {
        for (const unit of recruitableUnits) {
          for (const focus of [true, false]) {
            console.log(JSON.stringify(opening(size, biome, seed, unit, focus)));
          }
        }
        continue;
      }
      const first = simulate(size, biome, seed, false);
      const swapped = simulate(size, biome, seed, true);
      console.log(JSON.stringify(first));
      console.log(JSON.stringify(swapped));
      const counters = ['ticks', 'wave', 'firstLoss', 'sent', 'rescues', 'raidDamage'] as const;
      if (
        first.A !== swapped.B ||
        first.B !== swapped.A ||
        counters.some((k) => first[k] !== swapped[k])
      ) {
        throw Error(`Side bias at ${size}v${size}, ${biome}, seed ${seed}`);
      }
    }
  }
}
