import { activeCaptain } from './teams';
import { worldBalance } from '../config/world';
import type { WorldState } from './world';

/** Shared authority/UI calculation. COMs follow humans; absent humans retain their vote. */
export function combatSpeed(world: WorldState) {
  const round = world.round;
  const humans = world.seats.filter((seat) => !seat.com && activeCaptain(world, seat));
  const remaining =
    round?.phase === 'combat'
      ? Math.max(0, worldBalance.speedUpDelaySeconds - (round.combatElapsed ?? 0))
      : worldBalance.speedUpDelaySeconds;
  const available = round?.phase === 'combat' && remaining <= 0.000001 && humans.length > 0;
  const voters = available
    ? humans.filter((seat) => round?.speedVotes?.includes(seat.slot)).map((seat) => seat.slot)
    : [];
  return {
    available,
    remaining,
    voters,
    eligible: humans.length,
    multiplier: available
      ? 1 + ((worldBalance.maxCombatSpeed - 1) * voters.length) / humans.length
      : 1,
  };
}
