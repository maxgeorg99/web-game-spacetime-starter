import { expect, test } from 'bun:test';
import { CombatPlayback, type CombatFrame } from '../src/combat-playback';
import { freshWorld } from '../shared/game/world';

const server = 1_798_000_000_000;
function combat(ms: number) {
  const world = freshWorld();
  world.round = { phase: 'combat', remaining: 0, combatElapsed: ms / 1000 };
  return world;
}

function displayed(frame: CombatFrame) {
  const start = frame.from.round!.combatElapsed! * 1000;
  const end = frame.to.round!.combatElapsed! * 1000;
  return start + (end - start) * frame.progress;
}

test('a steady stream stays one tick behind receipt, independent of server clock or latency', () => {
  for (const latency of [0, 85, 200]) {
    const clock = new CombatPlayback();
    clock.push(combat(0), server, latency);
    clock.push(combat(100), server + 100, latency + 100);
    expect(displayed(clock.sample(latency + 150)!)).toBeCloseTo(50);
    expect(displayed(clock.sample(latency + 200)!)).toBeCloseTo(100);
    // Holding the last confirmed sample never invents movement while disconnected.
    expect(displayed(clock.sample(latency + 800)!)).toBeCloseTo(100);
  }
});

test('alternating 40 and 160 ms gaps produce continuous motion and the delay recovers', () => {
  const clock = new CombatPlayback();
  let next = 0;
  let previous = 0;
  let worstStep = 0;
  let smallestStep = Infinity;
  for (let now = 0; now <= 10_000; now += 10) {
    const jitter = next < 5000 && next % 200 ? 60 : 0;
    if (now >= next + jitter) {
      clock.push(combat(next), server + next, now);
      next += 100;
    }
    const cursor = displayed(clock.sample(now)!);
    if (now >= 1000) {
      smallestStep = Math.min(smallestStep, cursor - previous);
      worstStep = Math.max(worstStep, cursor - previous);
    }
    if (now === 4000) {
      expect(now - cursor).toBeCloseTo(160);
    }
    previous = cursor;
  }
  expect(smallestStep).toBeGreaterThan(8.99);
  expect(worstStep).toBeLessThan(11.01);
  expect(previous).toBeCloseTo(9900);
});

test('commands between ticks cannot restart movement or create duplicate combat cues', () => {
  const clock = new CombatPlayback();
  const first = combat(100);
  const second = combat(200);
  clock.push(first, server, 0);
  clock.push(combat(100), server + 40, 40);
  clock.push(second, server + 100, 100);
  clock.push(combat(200), server + 140, 140);
  clock.push(first, server, 145);
  const frame = clock.sample(150)!;
  expect(frame.from).toBe(first);
  expect(frame.to).toBe(second);
  expect(frame.progress).toBeCloseTo(0.5);
});

test('a suspended tab skips old positions instead of replaying the backlog', () => {
  const clock = new CombatPlayback();
  for (let time = 0; time <= 2000; time += 100) {
    clock.push(combat(time), server + time, time);
  }
  expect(displayed(clock.sample(2000)!)).toBeCloseTo(1900);
  expect(displayed(clock.sample(2500)!)).toBeCloseTo(2000);
});

test('a burst preserves intermediate samples, but a reconnect, draft or world switch drops history', () => {
  const clock = new CombatPlayback();
  clock.push(combat(0), server, 0);
  clock.push(combat(100), server + 100, 200);
  clock.push(combat(200), server + 200, 200);
  expect(displayed(clock.sample(200)!)).toBeLessThan(100);
  const resumed = combat(900);
  clock.push(resumed, server + 900, 920);
  expect(clock.sample(920)!.from).toBe(resumed);
  const draft = freshWorld();
  draft.round = { phase: 'draft', remaining: 10 };
  clock.push(draft, server + 1000, 1020);
  expect(clock.sample(1020)).toBeUndefined();
  clock.push(combat(0), server + 1100, 1120);
  clock.reset();
  expect(clock.sample(1120)).toBeUndefined();
});
