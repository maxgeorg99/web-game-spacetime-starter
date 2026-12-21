import { balance } from '../shared/config/island';
import type { WorldState } from '../shared/game/world';

const tick = balance.tickSeconds * 1000;
const windowTicks = 30;
const maxFrames = 4;
const maxGap = maxFrames * tick;

interface Snapshot {
  world: WorldState;
  time: number;
}

export interface CombatFrame {
  from: WorldState;
  to: WorldState;
  progress: number;
}

/** One presentation clock for all lanes. Only the battlefield samples history.
 * The UI and actions always use the latest authoritative world. */
export class CombatPlayback {
  private frames: Snapshot[] = [];
  private offsets: number[] = [];
  private playbackOffset = 0;
  private cursor = 0;
  private lastFrame = 0;
  private lastArrival = 0;

  reset() {
    this.frames.length = 0;
    this.offsets.length = 0;
  }

  push(world: WorldState, serverTime: number, arrival: number) {
    const active = world.round
      ? world.round.phase === 'combat'
      : world.seats.some(({ state }) => state.phase === 'combat');
    if (!active) {
      this.reset();
      return;
    }
    const last = this.frames.at(-1);
    if (last) {
      const gap = serverTime - last.time;
      if (gap <= 0) {
        return;
      }
      const elapsed = world.round?.combatElapsed;
      const previous = last.world.round?.combatElapsed;
      if (
        gap > maxGap ||
        arrival - this.lastArrival > maxGap ||
        (elapsed !== undefined && previous !== undefined && elapsed < previous)
      ) {
        this.reset();
      } else if (elapsed !== undefined && elapsed === previous) {
        // Builds, speed votes and other commands can publish between simulation ticks.
        return;
      }
    }

    // The absolute clock difference includes transit time. Its variation measures
    // jitter even when the server and browser clocks have unrelated origins.
    const offset = arrival - serverTime;
    this.offsets.push(offset);
    if (this.offsets.length > windowTicks) {
      this.offsets.shift();
    }
    const fastest = Math.min(...this.offsets);
    // Keep one interpolation interval, plus up to one more for observed jitter.
    const jitter = Math.min(tick, Math.max(...this.offsets) - fastest);
    this.playbackOffset = fastest + tick + jitter;
    if (!this.frames.length) {
      this.cursor = serverTime - tick;
      this.lastFrame = arrival;
    }
    this.lastArrival = arrival;
    this.frames.push({ world, time: serverTime });
    // Keep references only. Bursts after a suspended tab cannot queue a replay.
    if (this.frames.length > maxFrames) {
      this.frames.shift();
    }
  }

  sample(now: number): CombatFrame | undefined {
    const newest = this.frames.at(-1);
    if (!newest) {
      return;
    }
    const delta = Math.max(0, now - this.lastFrame);
    this.lastFrame = now;
    // Ease toward the desired delay. Growing the buffer must never rewind a unit,
    // and a late packet must never let a projectile pass its confirmed position.
    const target = now - this.playbackOffset;
    const behind = target - this.cursor;
    const advance =
      delta > maxGap || this.cursor < this.frames[0].time - tick
        ? Math.max(0, behind)
        : Math.max(delta * 0.9, Math.min(delta * 1.1, behind));
    this.cursor = Math.min(newest.time, this.cursor + advance);
    while (this.frames.length > 1 && this.frames[1].time <= this.cursor) {
      this.frames.shift();
    }
    const [a, b] = this.frames;
    const progress = b ? Math.max(0, (this.cursor - a.time) / (b.time - a.time)) : 0;
    return { from: a.world, to: b?.world ?? a.world, progress };
  }
}
