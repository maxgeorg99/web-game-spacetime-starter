import { activeCaptain } from './teams';
import { balance } from '../config';
import { stepComs } from './com';
import { combatSpeed } from './speed';
import { stepWorld, type WorldState } from './world';

/** One scheduler tick. Keep combat steps fixed; speed changes how many run, never their size. */
export function advanceWorld(
  world: WorldState,
  runComs: (world: WorldState) => boolean = stepComs,
): boolean {
  const phase = world.round?.phase;
  const speed = combatSpeed(world).multiplier;
  const survived = world.seats.map((seat) =>
    activeCaptain(world, seat) ? (seat.state.statistics?.seconds ?? 0) : null,
  );
  let steps = 1;
  let changed = false;
  if (phase === 'combat' && world.round) {
    world.round.combatElapsed = (world.round.combatElapsed ?? 0) + balance.tickSeconds;
    const budget = (world.round.stepRemainder ?? 0) + speed;
    steps = Math.floor(budget + 0.000001);
    world.round.stepRemainder = Math.max(0, budget - steps);
    changed = true;
  }
  for (let i = 0; i < steps; i++) {
    changed = runComs(world) || changed;
    changed = stepWorld(world, i === 0) || changed;
    // Never spend combat speed credit on drafting or another wave.
    if (world.round?.phase !== phase) {
      break;
    }
  }
  if (phase === 'combat') {
    // Count real scheduler ticks, including when votes change with fractional credit pending.
    // Combat/control durations intentionally remain simulation time.
    for (const seat of world.seats) {
      const before = survived[seat.slot];
      if (before !== null && seat.state.statistics) {
        seat.state.statistics.seconds = before + balance.tickSeconds;
      }
    }
  }
  return changed;
}
