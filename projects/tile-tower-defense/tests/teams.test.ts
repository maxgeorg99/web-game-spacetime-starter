import { expect, test } from 'bun:test';
import { balance, towerDef, treeDef, unitDef } from '../shared/config';
import { airshipPresentation } from '../shared/config/presentation';
import { rescueSquads, sides, teamBalance, teamMap, teamSizes } from '../shared/config/teams';
import { worldBalance } from '../shared/config/world';
import { Battlefield } from '../shared/game/battlefield';
import { chooseComAction, stepComs } from '../shared/game/com';
import { stepIsland } from '../shared/game/combat';
import { magicSpell } from '../shared/game/magic';
import type { Fighter, State, Tower } from '../shared/game/model';
import { matchOutcome } from '../shared/game/outcome';
import { applyExtension, pathExtensions } from '../shared/game/paths';
import { launch, advanceProjectiles } from '../shared/game/projectiles';
import { recruitAbility } from '../shared/game/recruit-effects';
import { farmStagingCells, recruitmentCells } from '../shared/game/recruitment';
import { fresh, income, placementEffect, position, sameCell } from '../shared/game/rules';
import { combatSpeed } from '../shared/game/speed';
import { towerSource } from '../shared/game/statistics';
import {
  canRaid,
  setDistrict,
  comRescue,
  readyToStart,
  rescueOptions,
  rescueTarget,
  teamMembers,
  teamScore,
} from '../shared/game/teams';
import {
  freshWorld,
  joinWorld,
  stepWorld,
  stagingCapacity,
  raidSpace,
  worldCommand,
  type WorldAction,
  type WorldState,
} from '../shared/game/world';
import { advanceWorld } from '../shared/game/world-clock';
import { crewOrigin, flightLift, pickTile, projectTile } from '../src/island-projection';

function order(world: WorldState, action: WorldAction, slot = 0) {
  const seat = world.seats[slot];
  return worldCommand(world, seat.owner!, seat.sequence, action);
}
function lobby(size = 2) {
  const w = joinWorld(freshWorld(42), 'host');
  return order(w, { type: 'set-mode', kind: 'coop', count: size * 2 });
}
function start(size = 2) {
  let w = lobby(size);
  for (let i = 1; i < size * 2; i++) {
    w = joinWorld(w, 'human' + i);
  }
  return order(w, { type: 'begin' });
}
function combat(size = 2) {
  const w = start(size);
  w.round = { phase: 'combat', remaining: 0 };
  for (const { state: s } of w.seats) {
    s.phase = 'combat';
    s.offers = [];
    s.queue = [];
    s.nextId = 100;
  }
  return w;
}
function enemy(id: number, progress: number, hp = 100): Fighter {
  return { id, kind: 'slime', progress, health: hp, maxHealth: hp, cooldown: 0 };
}
function at(state: State, x: number, y: number) {
  return { x: state.district!.x + x, y };
}
function tower(lane: State, builder: number, kind: Tower['kind'] = 'watchtower'): Tower {
  const placed: Tower = {
    id: 1,
    kind,
    ...at(lane, -2, 0),
    builder,
    spent: towerDef(kind).cost,
    ranks: {},
    cooldown: 0,
    magicVersion: 1,
  };
  lane.towers.push(placed);
  return placed;
}
function fall(s: State) {
  s.lives = 0;
  s.phase = 'lost';
}

test('Team livestock has a two-tile route to the keep with every recruit slot filled', () => {
  const state = fresh(true);
  setDistrict(state, 1, 1, 4);
  const staging = recruitmentCells(state);
  const pasture = farmStagingCells(staging);
  const x = state.district!.x;
  expect(staging).toHaveLength(10);
  expect(new Set(staging.map((cell) => `${cell.x},${cell.y}`)).size).toBe(10);
  expect(staging.slice(0, 8).every((cell) => cell.x !== x)).toBe(true);
  expect(pasture).toEqual([
    { x, y: teamMap.keep + 1 },
    { x, y: teamMap.keep + 2 },
  ]);
  expect(state.path!.at(-1)).toEqual({ x, y: teamMap.keep });
});

test('fresh opt-in teams from 2v2 to 8v8 have contiguous, disjoint land through every draft', () => {
  for (const n of teamSizes) {
    const w = lobby(n);
    expect(w.seats.length).toBe(n * 2);
    expect(readyToStart(w)).toBeFalse();
    expect(() => order(w, { type: 'begin' })).toThrow();
    const full = order(w, { type: 'fill-coms' });
    expect(readyToStart(full)).toBeTrue();
    const match = order(full, { type: 'begin' });
    expect(match.round?.phase).toBe('draft');
    for (const side of sides) {
      const seats = teamMembers(match, side);
      expect(seats).toHaveLength(n);
      const cells = new Set<string>();
      for (const { state: s } of seats) {
        for (let j = 0; j < teamMap.drafts; j++) {
          const options = pathExtensions(s);
          expect(options).toHaveLength(2);
          for (const option of options) {
            expect(option.path.some((p) => sameCell(p, option.discovery))).toBeFalse();
            expect(option.land.some((p) => sameCell(p, option.discovery))).toBeTrue();
          }
          applyExtension(s, options[j % 2], 'quarry');
        }
        expect(pathExtensions(s)).toHaveLength(0);
        for (const p of [...s.tiles, ...recruitmentCells(s)]) {
          const id = p.x + ',' + p.y;
          if (cells.has(id)) {
            throw Error('Overlapping territory ' + id);
          }
          cells.add(id);
        }
        expect(
          s.path!.every(
            (p, i, path) => !i || Math.hypot(p.x - path[i - 1].x, p.y - path[i - 1].y) === 1,
          ),
        ).toBeTrue();
      }
    }
  }
});

test('both team shores face inward, stay apart at full size and pick the right tile', () => {
  for (const n of teamSizes) {
    const world = lobby(n);
    const left = crewOrigin('A', n),
      right = crewOrigin('B', n);
    for (const { state } of teamMembers(world, 'A')) {
      for (let j = 0; j < teamMap.drafts; j++) {
        applyExtension(state, pathExtensions(state)[j % 2], 'quarry');
      }
      const cells = [...state.tiles, ...recruitmentCells(state)];
      const valid = cells.every((cell) => {
        const a = projectTile(left, false, cell);
        const b = projectTile(right, true, cell);
        return (
          a.y === b.y &&
          a.x + b.x === 1000 &&
          b.x - a.x >= 2 * 92 &&
          sameCell(pickTile(left, false, a.x - 12, a.y + 4), cell) &&
          sameCell(pickTile(right, true, b.x + 12, b.y + 4), cell)
        );
      });
      expect(valid).toBeTrue();
      const entry = state.path![0],
        keep = state.path!.at(-1)!;
      expect(projectTile(left, false, entry).x).toBeGreaterThan(projectTile(left, false, keep).x);
      expect(projectTile(right, true, entry).x).toBeLessThan(projectTile(right, true, keep).x);
    }
  }
  const classic = { x: -1500, y: 1100 };
  expect(projectTile(classic, false, { x: 2, y: -1 })).toEqual({ x: -862, y: 1425 });
  expect(pickTile(classic, false, -862, 1425)).toEqual({ x: 2, y: -1 });
});

test('opposing flights clear each other at midcourse and reach their berths at ground level', () => {
  for (const t of [0.4, 0.5, 0.6]) {
    expect(Math.abs(flightLift(t, 'A') - flightLift(t, 'B'))).toBeGreaterThan(
      airshipPresentation.size,
    );
  }
  expect(flightLift(0.5)).toBe(70);
  for (const side of sides) {
    expect(flightLift(0, side)).toBe(0);
    expect(flightLift(1, side)).toBeCloseTo(0, 8);
  }
});

test('straight roads can pair adjacent discoveries and pay the previewed bonus', () => {
  const s = lobby().seats[0].state;
  applyExtension(s, pathExtensions(s)[0], 'forest');
  const straight = pathExtensions(s).find((option) => option.path.length === 2)!;
  const before = income(s);
  const bonus = placementEffect(s, 'farm', straight.entrance);
  expect(bonus.meat).toBeGreaterThan(
    placementEffect(s, 'farm', pathExtensions(s)[0].entrance).meat,
  );
  applyExtension(s, straight, 'farm');
  expect(income(s).meat).toBe(before.meat + bonus.meat);
});

test('team setup is host-only, atomic, preserves identity through swaps, and locks after start', () => {
  let w = joinWorld(lobby(), 'friend');
  expect(() => order(w, { type: 'set-mode', kind: 'coop', count: 6 }, 1)).toThrow();
  expect(() => order(w, { type: 'set-capacity', count: 8 })).toThrow();
  for (const count of [2, 3, 5, 17, 18, NaN]) {
    expect(() => order(w, { type: 'set-mode', kind: 'coop', count })).toThrow();
  }
  expect(() => order(w, { type: 'swap-teams', target: 0, count: 1 })).toThrow();
  expect(() => order(w, { type: 'swap-teams', target: 1, count: 2 }, 1)).toThrow();
  const larger = order(w, { type: 'set-mode', kind: 'coop', count: 8 });
  expect(larger.teams).toEqual(['A', 'A', 'A', 'A', 'B', 'B', 'B', 'B']);
  w = order(w, { type: 'swap-teams', target: 1, count: 2 });
  expect(w.teams).toEqual(['A', 'B', 'A', 'B']);
  expect(w.seats[1].owner).toBe('friend');
  expect(w.seats[1].sequence).toBe(0);
  const old = order(w, { type: 'set-mode', kind: 'ffa', count: 4 });
  expect(old.teams).toBeUndefined();
  expect(old.seats[1].state.district).toBeUndefined();
  const full = order(order(w, { type: 'set-mode', kind: 'coop', count: 8 }), { type: 'fill-coms' });
  expect(full.teams?.slice(0, 4)).toEqual(w.teams);
  expect(() => order(full, { type: 'set-mode', kind: 'coop', count: 4 })).toThrow();
  const begun = order(full, { type: 'begin' });
  expect(() => order(begun, { type: 'swap-teams', target: 1, count: 0 })).toThrow();
  expect(() => order(begun, { type: 'set-mode', kind: 'ffa', count: 8 })).toThrow();
  expect(joinWorld(begun, 'watch')).toBe(begun);
  expect(() =>
    worldCommand(begun, 'watch', 0, {
      type: 'build',
      kind: 'holy',
      ...at(begun.seats[1].state, -2, 0),
    }),
  ).toThrow();
  const classic = joinWorld(freshWorld(), 'host');
  delete classic.supportsTeams;
  expect(() => order(classic, { type: 'set-mode', kind: 'coop', count: 4 })).toThrow();
  expect(readyToStart(joinWorld(classic, 'second'))).toBeTrue();
});

test('ally building pays the builder wallet once, blocks contention and foreign upgrades, and reconnects', () => {
  const w = start(),
    point = at(w.seats[1].state, -2, 0);
  const build = { type: 'build', target: 1, kind: 'watchtower', ...point } as const;
  let after = order(w, build);
  expect(w.seats[1].state.towers).toHaveLength(0);
  const placed = after.seats[1].state.towers[0];
  expect(placed.builder).toBe(0);
  expect(after.seats[0].state.gold).toBe(balance.startGold - 50);
  expect(after.seats[1].state.gold).toBe(balance.startGold);
  expect(after.seats[1].sequence).toBe(w.seats[1].sequence);
  expect(() => order(after, build, 1)).toThrow();
  expect(() => order(after, build, 3)).toThrow();
  const upgrade = {
    type: 'upgrade',
    target: 1,
    tower: placed.id,
    node: treeDef('watchtower').nodes[0].id,
  } as const;
  expect(() => order(after, upgrade, 1)).toThrow();
  after = order(joinWorld(JSON.parse(JSON.stringify(after)), 'host'), upgrade);
  expect(after.seats[0].state.statistics!.upgradeGold).toBeGreaterThan(0);
  expect(after.seats[1].state.statistics!.upgradeGold).toBe(0);
  const sell = { type: 'sell', target: 1, tower: placed.id } as const;
  expect(() => order(after, sell, 1)).toThrow();
  after = order(after, sell);
  expect(after.seats[1].state.towers).toHaveLength(0);
  expect(after.seats[0].state.statistics!.saleGold).toBeGreaterThan(0);
  expect(after.seats[1].state.statistics!.saleGold).toBe(0);
});

test('one cooldown across roads, nearest keep wins over higher raw progress, ids repeat safely', () => {
  const w = combat();
  const [left, right, rival] = w.seats.map((s) => s.state);
  const gun = tower(right, 0);
  // Right has the longer route, so its higher progress is still farther from the keep.
  applyExtension(right, pathExtensions(right)[0], 'forest');
  left.enemies = [enemy(9, 7)];
  right.enemies = [enemy(9, 7.1)];
  rival.enemies = [enemy(9, 11)];
  stepWorld(w);
  expect(gun.casts).toBe(1);
  expect(right.projectiles).toHaveLength(1);
  expect(right.projectiles[0].targetLane).toBe(0);
  const restored: WorldState = JSON.parse(JSON.stringify(w));
  for (let i = 0; i < 3; i++) {
    stepWorld(restored);
  }
  const [a, b, c] = restored.seats.map((s) => s.state);
  expect(a.enemies[0].health).toBeLessThan(100);
  expect(b.enemies[0].health).toBe(100);
  expect(c.enemies[0].health).toBe(100);
  expect(a.statistics!.damage).toBeGreaterThan(0);
  expect(b.statistics!.damage).toBe(0);
  expect(b.towers[0].statistics?.shots).toBe(1);
  a.enemies = [];
  for (let i = 0; i < 6; i++) {
    stepWorld(restored);
  }
  expect(b.towers[0].casts).toBe(2);
  expect(b.projectiles[0]?.targetLane).toBe(1);
});

test('same-lane near ties retain precise progress on long roads', () => {
  const [a, b] = combat().seats.map((s) => s.state);
  const gun = tower(b, 0);
  const entry = at(b, 0, -3);
  gun.x = entry.x - 1;
  gun.y = entry.y;
  a.enemies = [];
  b.enemies = [enemy(1, 1), enemy(2, 1 + Number.EPSILON)];
  stepIsland([a, b]);
  expect(b.projectiles[0].target).toBe(2);
});

test('cross-road kill and burn belong to builder, lane keeps bounty, sold tower cannot alias local id', () => {
  const [a, b] = combat().seats.map((s) => s.state);
  const gun = tower(b, 1, 'sentinel');
  gun.ranks = { 'fire-attune': 3 };
  const decoy = tower(a, 0);
  decoy.cooldown = 100;
  const victim = enemy(1, 7, 22);
  a.enemies = [victim];
  stepIsland([a, b]);
  b.towers = [];
  for (let i = 0; i < 12 && !victim.burn; i++) {
    stepIsland([a, b]);
  }
  expect(victim.burn?.source?.builder).toBe(1);
  expect(victim.health).toBeGreaterThan(0);
  for (let i = 0; i < 30 && a.enemies.length; i++) {
    stepIsland([a, b]);
  }
  expect(a.enemies).toHaveLength(0);
  expect(a.statistics!.bounty).toBeGreaterThan(0);
  expect(b.statistics!.bounty).toBe(0);
  expect(b.statistics!.kills).toBe(1);
  expect(b.statistics!.damage).toBeCloseTo(22);
  expect(decoy.statistics).toBeUndefined();
});

test('splash, lightning and intercept use road-qualified targets and never borrow a rival', () => {
  const [a, b, c] = combat().seats.map((s) => s.state);
  const x = enemy(1, 7),
    y = enemy(1, 4),
    z = enemy(1, 7);
  a.enemies = [x];
  b.enemies = [y];
  c.enemies = [z];
  const gun = tower(b, 1, 'sentinel');
  const field = new Battlefield([a, b]);
  const fire = (splash: number, magic = false) => {
    const spell = magic
      ? { ...magicSpell(gun, 10), jumps: 3, jumpRange: 2.1, retention: 1 }
      : undefined;
    launch(
      b,
      position(7, a),
      x,
      towerDef('watchtower').projectile,
      10,
      splash,
      true,
      0,
      spell,
      undefined,
      towerSource(gun, b),
      a,
    );
    advanceProjectiles(b, 1, field);
  };
  fire(2.1);
  expect([x.health, y.health, z.health]).toEqual([90, 90, 100]);
  fire(0, true);
  expect(b.projectiles[0].targetLane).toBe(1);
  advanceProjectiles(b, 1, field);
  expect(b.projectiles).toHaveLength(0);
  expect([x.health, y.health, z.health]).toEqual([80, 80, 100]);
  x.captainSlot = 2;
  x.kind = 'archer';
  x.ability = recruitAbility('archer', 100);
  fire(0);
  expect(x.health).toBe(80);
  expect(a.recruitEvents?.[0].kind).toBe('intercept');
  expect(b.recruitEvents).toBeUndefined();
});

test('no allied raids, no self send, refunds at departure, no premature team result', () => {
  let w = start();
  const send = { type: 'send', kind: 'archer', count: 2, target: 2 } as const;
  for (const target of [0, 1, 5]) {
    expect(() => order(w, { ...send, target })).toThrow();
  }
  w = order(w, send);
  fall(w.seats[2].state);
  w.round!.remaining = 0;
  stepWorld(w);
  expect(w.seats[0].state.meat).toBe(balance.startMeat);
  expect(w.seats[0].state.statistics!.meatSpent).toBe(0);
  expect(w.flights).toHaveLength(0);
  expect(matchOutcome(w, 2)).toBeUndefined();
  expect(canRaid(w, 2, 1)).toBeTrue();
  expect(canRaid(w, 0, 2)).toBeFalse();
});

test('concentrated attacks share a per-road opening budget, then return to the normal ceiling', () => {
  let w = start(8);
  const send = { type: 'send', kind: 'archer', target: 8 } as const;
  w = order(w, { ...send, count: 8 });
  const left = teamBalance.openingRaidSlots[0] - 8;
  expect(stagingCapacity(w, w.seats[1], 8)).toBe(left);
  w = order(w, { ...send, count: left }, 1);
  expect(() => order(w, { ...send, count: 1 }, 2)).toThrow();
  expect(stagingCapacity(w, w.seats[2], 9)).toBe(teamBalance.openingRaidSlots[0]);
  expect(w.seats[2].state.meat).toBe(balance.startMeat);
  w.round!.remaining = 0;
  stepWorld(w);
  expect(w.flights.reduce((n, f) => n + f.count, 0)).toEqual(teamBalance.openingRaidSlots[0]);
  expect(stagingCapacity(w, w.seats[2], 8)).toBe(teamBalance.openingRaidSlots[1]);
  expect(raidSpace(w, 8, teamBalance.openingRaidSlots.length + 1)).toEqual({
    limit: worldBalance.maxIncomingUnits,
    reserved: 0,
    remaining: worldBalance.maxIncomingUnits - teamBalance.openingRaidSlots[0],
  });
});

test('all team planning windows last 20 seconds, including the opening and after the last tile', () => {
  const w = start();
  for (let wave = 0; wave <= teamMap.drafts; wave++) {
    expect(w.round).toEqual({ phase: 'draft', remaining: 20 });
    expect(w.seats[0].state.phase).toBe(wave < teamMap.drafts ? 'draft' : 'prepare');
    for (let tick = 1; tick < 20 / balance.tickSeconds; tick++) {
      advanceWorld(w);
    }
    expect(w.round?.phase).toBe('draft');
    advanceWorld(w);
    expect(w.round?.phase).toBe('combat');
    for (const seat of w.seats) {
      seat.state.queue = [];
    }
    advanceWorld(w);
  }
});

test('losing a keep removes local and remote towers and shots once, without a sale or a refund', () => {
  let w = combat(3);
  const [lost, ally, other, rival] = w.seats.map((s) => s.state);
  tower(lost, 0);
  tower(lost, 1).id = 2;
  const doomed = tower(ally, 0);
  const kept = tower(ally, 1);
  kept.id = 2;
  kept.x = ally.district!.x + 1;
  kept.y = -1;
  tower(other, 0);
  tower(rival, 3);
  lost.lives = 1;
  lost.enemies = [enemy(70, lost.path!.length - 1)];
  ally.enemies = [enemy(70, 0, 1000)];
  for (const [source, target] of [
    [doomed, ally],
    [kept, lost],
    [kept, ally],
  ] as const) {
    launch(
      ally,
      source,
      target.enemies[0],
      { art: 'arrow', speed: 1 },
      10,
      0,
      true,
      48,
      undefined,
      'pierce',
      towerSource(source, ally),
      target,
    );
  }
  const gold = lost.gold;
  stepWorld(w);
  expect(lost.phase).toBe('lost');
  expect(lost.towers).toHaveLength(0);
  expect(ally.towers).toEqual([kept]);
  expect(other.towers).toHaveLength(0);
  expect(rival.towers).toHaveLength(1);
  expect(ally.projectiles.length).toBeGreaterThan(0);
  expect(ally.projectiles.every((p) => p.source?.builder === 1 && p.targetLane === 1)).toBeTrue();
  expect(lost.gold).toBe(gold);
  expect(lost.statistics!.saleGold).toBe(0);
  expect(ally.statistics!.saleGold).toBe(0);
  expect(() => order(w, { type: 'sell', tower: doomed.id, target: 1 })).toThrow();
  w = order(w, { type: 'build', target: 1, kind: 'watchtower', x: doomed.x, y: doomed.y });
  stepWorld(w);
  expect(w.seats[1].state.towers.map((t) => t.builder)).toEqual([1, 0]);
});

test('rescue is atomic and bounded, unarmed neutrals pass archers, survivors expire and do not hold the next wave', () => {
  let w = combat(3);
  const lane = w.seats[1].state;
  lane.enemies = [enemy(1, 0)];
  lane.queue = ['slime'];
  lane.spawnIn = 200;
  const help = { type: 'reinforce', target: 1, count: 1 } as const;
  expect(() => order(w, { ...help, target: 0 })).toThrow();
  expect(() => order(w, { ...help, target: 3 })).toThrow();
  expect(() => order(w, { ...help, count: 2 })).toThrow();
  w = order(w, help);
  expect(() => order(w, help, 2)).toThrow();
  expect(() => order(w, help)).toThrow();
  expect(w.seats[0].state.meat).toBe(balance.startMeat - 4);
  expect(w.seats[1].sequence).toBe(0);
  expect(w.seats[0].state.statistics!.sent).toBe(0);
  expect(w.seats[0].state.statistics!.rescues).toBe(1);
  w = JSON.parse(JSON.stringify(w));
  const state = w.seats[1].state;
  expect(state.recruits).toHaveLength(2);
  state.recruits[0].progress = 0;
  state.recruits[0].cooldown = 100;
  state.enemies[0].maxHealth = state.enemies[0].health = 10000;
  stepWorld(w);
  expect(state.enemies[0].progress).toBeGreaterThan(0);
  for (let i = 1; i < teamBalance.rescue.seconds / balance.tickSeconds; i++) {
    stepWorld(w);
  }
  expect(state.recruits).toHaveLength(0);
  state.queue = [];
  state.enemies = [];
  stepWorld(w);
  expect(w.round!.phase).toBe('draft');
  expect(w.round!.rescues).toBeUndefined();
});

test('rescue suggestions favor imminent leaks and low health, skipping clear or covered roads', () => {
  const w = combat(4);
  const [captain, clear, far, close] = w.seats.map((s) => s.state);
  captain.lives = 1;
  clear.lives = 2;
  far.lives = 3;
  far.enemies = [enemy(1, 0)];
  close.enemies = [enemy(1, close.path!.length - 2)];
  expect(rescueTarget(w, 0)?.slot).toBe(3);
  expect(rescueTarget(w, 0, 2)?.slot).toBe(2);
  expect(rescueTarget(w, 0, 4)?.slot).toBe(3);
  far.enemies[0].progress = far.path!.length - 2;
  expect(rescueTarget(w, 0)?.slot).toBe(2);
  w.round!.rescues = [{ from: 1, to: 2 }];
  expect(rescueTarget(w, 0)?.slot).toBe(3);
  fall(close);
  fall(far);
  fall(clear);
  expect(rescueTarget(w, 0)).toBeUndefined();
});

test('displaced helpers use the surviving road’s wave and can still send a squad', () => {
  const w = combat(3);
  fall(w.seats[0].state);
  const ally = w.seats[2].state;
  ally.wave = 9;
  ally.enemies = [enemy(1, 2)];
  const suggested = rescueTarget(w, 0)!;
  expect(suggested.slot).toBe(2);
  const help = { type: 'reinforce', target: suggested.slot, kind: 'warrior' } as const;
  expect(() => order(w, { ...help, count: 1 })).toThrow('combat');
  const next = order(w, { ...help, count: suggested.state.wave + 1 });
  expect(next.seats[2].state.recruits[0].kind).toBe('warrior');
});

test('legacy worlds show only archers until an upgraded server advertises squad selection', () => {
  const w = combat();
  delete w.supportsRescueChoices;
  expect(rescueOptions(w).map((s) => s.unit)).toEqual(['archer']);
  const updated = joinWorld(w, 'host');
  expect(rescueOptions(updated).map((s) => s.unit)).toEqual(['archer', 'warrior', 'swordsman']);
  expect(updated.seats).toEqual(w.seats);
  expect(joinWorld(updated, 'host')).toBe(updated);
});

test('COMs use affordable defenders for immediate threats and respect the shared limit', () => {
  const w = combat();
  const ally = w.seats[1];
  const end = ally.state.path!.length - 1;
  ally.state.enemies = [enemy(1, 0)];
  expect(comRescue(w, 0, ally)).toBeUndefined();
  ally.state.enemies[0].progress = end - 3;
  expect(comRescue(w, 0, ally)?.unit).toBe('archer');
  ally.state.enemies.push(enemy(2, end - 2));
  expect(comRescue(w, 0, ally)?.unit).toBe('warrior');
  w.seats[0].state.meat = 3;
  expect(comRescue(w, 0, ally)?.unit).toBe('swordsman');
  w.round!.rescues = [{ from: 0, to: 1 }];
  expect(comRescue(w, 0, ally)).toBeUndefined();
});

test('each rescue charges its own cost, survives reconnect and shares both wave limits', () => {
  for (const squad of rescueSquads) {
    let w = combat(3);
    const help = { type: 'reinforce', target: 1, count: 1, kind: squad.unit } as const;
    w.seats[1].state.enemies = [enemy(1, 7)];
    w.seats[2].state.enemies = [enemy(1, 7)];
    w.seats[0].state.meat = squad.cost - 1;
    expect(() => order(w, help)).toThrow('meat');
    w.seats[0].state.meat++;
    w = joinWorld(JSON.parse(JSON.stringify(order(w, help))), 'host');
    expect(w.seats[0].state.meat).toBe(0);
    expect(w.seats[0].state.statistics).toMatchObject({
      meatSpent: squad.cost,
      rescues: 1,
      sent: 0,
    });
    expect(w.round?.rescues).toEqual([{ from: 0, to: 1, unit: squad.unit }]);
    expect(w.seats[1].state.recruits).toHaveLength(squad.count);
    for (const fighter of w.seats[1].state.recruits) {
      expect(fighter).toMatchObject({
        kind: squad.unit,
        rescue: { from: 0, remaining: teamBalance.rescue.seconds },
      });
    }
    expect(() => order(w, { ...help, target: 2, kind: 'archer' })).toThrow('sent');
    expect(() => order(w, { ...help, kind: 'warrior' }, 2)).toThrow('received');
  }
});

test('unsupported help cannot spend meat, old orders still send archers and squad size respects capacity', () => {
  const w = combat();
  const lane = w.seats[1].state;
  lane.enemies = [enemy(1, 0)];
  const help = { type: 'reinforce', target: 1, count: 1 } as const;
  for (const kind of ['knight', 'dragon', 'watchtower', 'constructor', '__proto__']) {
    expect(() => order(w, { ...help, kind })).toThrow('Unknown reinforcement');
  }
  expect(w.seats[0].state.meat).toBe(balance.startMeat);
  expect(order(w, { ...help, kind: '' }).seats[1].state.recruits.map((r) => r.kind)).toEqual([
    'archer',
    'archer',
  ]);
  lane.recruits = Array.from({ length: balance.maxRecruits - 1 }, (_, i) => enemy(i + 2, 1));
  expect(() => order(w, help)).toThrow('full');
  expect(order(w, { ...help, kind: 'warrior' }).seats[1].state.recruits).toHaveLength(
    balance.maxRecruits,
  );
});

test('rescue warriors hold unarmed enemies only until expiry, swordsmen strike quickly and ordinary units stay unchanged', () => {
  for (const kind of ['warrior', 'swordsman'] as const) {
    let w = combat();
    const end = w.seats[1].state.path!.length - 1;
    w.seats[1].state.enemies = [enemy(1, end - 0.3, 5000)];
    w = order(w, { type: 'reinforce', target: 1, count: 1, kind });
    const lane = w.seats[1].state;
    stepWorld(w);
    expect(lane.enemies[0].health).toBeLessThan(5000);
    if (kind === 'warrior') {
      for (let i = 1; i < teamBalance.rescue.seconds / balance.tickSeconds; i++) {
        stepWorld(w);
      }
      expect(lane.recruits).toHaveLength(0);
      expect(lane.enemies[0].progress).toBe(end - 0.3);
      stepWorld(w);
      expect(lane.enemies[0].progress).toBeGreaterThan(end - 0.3);
    } else {
      expect(lane.recruits[0].cooldown).toBe(0.5);
      expect(lane.enemies[0].progress).toBeGreaterThan(end - 0.3);
    }
    expect(unitDef(kind).damage).toBe(kind === 'warrior' ? 20 : 0);
  }
});

test('a displaced captain can play, pay, vote, earn base income and win with a surviving teammate', () => {
  let w = combat();
  fall(w.seats[0].state);
  w.round!.combatElapsed = 40;
  w = order(w, { type: 'speed-vote', count: 1 });
  expect(combatSpeed(w).voters).toEqual([0]);
  w = order(w, { type: 'build', target: 1, kind: 'watchtower', ...at(w.seats[1].state, -2, 0) });
  w = order(w, { type: 'send', kind: 'archer', target: 3, count: 1 });
  const gold = w.seats[0].state.gold;
  stepWorld(w);
  expect(w.round!.phase).toBe('draft');
  expect(w.seats[0].state.gold).toBe(gold + balance.waveGold);
  w.round!.remaining = 0;
  stepWorld(w);
  expect(w.flights[0].from).toBe(0);
  expect(w.flights[0].departureSlot).toBe(1);
  for (const slot of [2, 3]) {
    fall(w.seats[slot].state);
  }
  stepWorld(w);
  expect(w.round!.phase).toBe('finished');
  expect([0, 1, 2, 3].map((i) => matchOutcome(w, i))).toEqual([
    'victory',
    'victory',
    'defeat',
    'defeat',
  ]);
});

test('same-step wipe draws and wave cap compares total HP including lost teammates', () => {
  const w = combat();
  for (const { state: s } of w.seats) {
    s.lives = 1;
    s.enemies = [enemy(1, s.path!.length - 1)];
  }
  stepWorld(w);
  expect(w.round!.phase).toBe('finished');
  expect(matchOutcome(w, 1)).toBe('draw');
  for (const hp of [
    [0, 14, 7, 6],
    [1, 4, 0, 5],
    [0, 2, 3, 0],
  ]) {
    const last = combat();
    for (const { state: s, slot } of last.seats) {
      s.wave = worldBalance.matchWaves - 1;
      s.lives = hp[slot];
      if (!s.lives) {
        fall(s);
      }
    }
    stepWorld(last);
    expect(last.round?.waveLimitReached).toBe(true);
    const difference = hp[0] + hp[1] - hp[2] - hp[3];
    expect(matchOutcome(last, 0)).toBe(
      difference > 0 ? 'victory' : difference < 0 ? 'defeat' : 'draw',
    );
    expect(matchOutcome(last, 1)).toBe(matchOutcome(last, 0));
  }
});

test('a same-tick relic heal cannot change the opposing COM’s raid target based on seat order', () => {
  const w = start();
  const defender = w.seats[0];
  const attacker = w.seats[2];
  defender.state.lives = 17;
  defender.state.offers = ['relic'];
  defender.com = { captain: 'ivo', seed: 42, decisionIn: 0, raidIn: 9 };
  attacker.state.phase = 'prepare';
  attacker.state.offers = [];
  tower(attacker.state, attacker.slot);
  attacker.com = { captain: 'rook', seed: 5, decisionIn: 0, raidIn: 0 };
  expect(chooseComAction(w, attacker)).toMatchObject({ type: 'send', target: defender.slot });
  stepComs(w);
  expect(w.seats[0].state.lives).toBe(20);
  expect(w.seats[2].staging?.[0].target).toBe(defender.slot);
});

test('COMs keep playing without surviving human roads and only target opposing captains', () => {
  const w = order(order(lobby(8), { type: 'fill-coms' }), { type: 'begin' });
  fall(w.seats[0].state);
  for (const s of w.seats) {
    if (s.com) {
      s.com.raidIn = 0;
    }
  }
  const firstLandings = worldBalance.draftSeconds + worldBalance.flightSeconds + 1;
  for (let i = 0; i < firstLandings / balance.tickSeconds; i++) {
    advanceWorld(w);
    for (const seat of w.seats) {
      for (const t of seat.staging ?? []) {
        if (!canRaid(w, seat.slot, t.target)) {
          throw Error('friendly raid');
        }
      }
    }
  }
  expect(w.round?.phase).toBe('combat');
  expect(teamScore(w, 'A')).toBeGreaterThan(0);
  expect(w.seats.some((s) => s.state.towers.length > 0)).toBeTrue();
  const ally = w.seats[1];
  ally.state.enemies = [enemy(99, ally.state.path!.length - 2)];
  const helper = w.seats[2];
  helper.state.meat = 20;
  w.round!.rescues = [];
  expect(chooseComAction(w, helper)).toMatchObject({ type: 'reinforce', target: 1 });
});
