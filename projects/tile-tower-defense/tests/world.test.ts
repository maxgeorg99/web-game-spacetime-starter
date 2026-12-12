import { recruitAbility } from '../shared/game/recruit-effects';
import { recruitDepartureWave, scaledRecruitStats } from '../shared/game/unit-balance';
import { recruitmentStacks } from '../shared/game/recruitment';
import { advanceWorld } from '../shared/game/world-clock';
import { combatSpeed } from '../shared/game/speed';
import { matchOutcome } from '../shared/game/outcome';
import { launch, advanceProjectiles } from '../shared/game/projectiles';
import { position } from '../shared/game/rules';
import { damageMatrix } from '../shared/config/damage';
import { bevyUnits, recruitableUnits } from '../shared/config/bevy-units';
import { expect, test } from 'bun:test';
import { freshWorld, joinWorld, worldCommand, stepWorld } from '../shared/game/world';
import { stepComs, chooseComAction } from '../shared/game/com';
import { fresh } from '../shared/game/rules';
import { balance, towerDef, towers } from '../shared/config';
import { comCaptains } from '../shared/config/com';
import { worldBalance } from '../shared/config/world';

function soloWithCom() {
  return worldCommand(joinWorld(freshWorld(), 'alice'), 'alice', 0, { type: 'add-com' });
}

test('account pictures follow their seat and refresh on rejoin without changing gameplay', () => {
  const picture = 'https://cdn.discordapp.com/avatars/123/avatar.png';
  const world = joinWorld(freshWorld(), 'alice', undefined, 'Alice', picture);
  expect(world.seats[0].picture).toBe(picture);
  const playing = worldCommand(joinWorld(world, 'bob'), 'alice', 0, { type: 'begin' });
  const updated = joinWorld(playing, 'alice', undefined, 'Alice', '');
  expect(updated.seats[0].picture).toBe('');
  expect(updated.seats[0].state).toEqual(playing.seats[0].state);
  expect(playing.seats[0].picture).toBe(picture);
  expect(joinWorld(world, 'alice', undefined, 'Alice', picture)).toBe(world);
  expect(joinWorld(world, 'alice', undefined, 'Renamed').seats[0].picture).toBe(picture);
  expect(joinWorld(playing, 'spectator', undefined, 'Spectator', picture)).toBe(playing);
  expect(joinWorld(freshWorld(), 'guest').seats[0].picture).toBeUndefined();
});

test('only the host manages COM seats in the lobby and removal frees a human seat', () => {
  let world = joinWorld(soloWithCom(), 'bob');
  expect(world.seats[1].com).toBeDefined();
  expect(world.seats[1].state).toEqual(fresh(true));
  expect(world.seats[2].owner).toBe('bob');
  expect(() => worldCommand(world, 'bob', 0, { type: 'add-com' })).toThrow('host');
  expect(() => worldCommand(world, 'bob', 0, { type: 'remove-com', target: 1 })).toThrow('host');
  expect(() => worldCommand(world, 'alice', 0, { type: 'add-com' })).toThrow('changed');
  expect(() => worldCommand(world, 'alice', 1, { type: 'remove-com', target: 2 })).toThrow(
    'COM player',
  );
  world = worldCommand(world, 'alice', 1, { type: 'add-com' });
  expect(() => worldCommand(world, 'alice', 2, { type: 'add-com' })).toThrow('occupied');
  world = worldCommand(world, 'alice', 2, { type: 'remove-com', target: 1 });
  world = joinWorld(world, 'carol');
  expect(world.seats[1].owner).toBe('carol');
  expect(world.seats[1].com).toBeUndefined();
  world = worldCommand(world, 'alice', 3, { type: 'begin' });
  expect(() => worldCommand(world, 'alice', 4, { type: 'remove-com', target: 3 })).toThrow('lobby');
  expect(() => worldCommand(world, 'alice', 4, { type: 'add-com' })).toThrow('lobby');
});

test('solo COMs draft, pay for towers and upgrades, and send paid expeditions on the server clock', () => {
  let world = soloWithCom();
  const lobby = JSON.stringify(world);
  expect(stepComs(world)).toBe(false);
  expect(JSON.stringify(world)).toBe(lobby);
  world = worldCommand(world, 'alice', 1, { type: 'begin' });
  let spentMeat = 0;
  let raids = 0;
  for (let tick = 0; tick < worldBalance.openingDraftSeconds / balance.tickSeconds; tick++) {
    const stagedBefore = world.seats[1].staging?.length ?? 0;
    stepComs(world);
    for (const troop of (world.seats[1].staging ?? []).slice(stagedBefore)) {
      spentMeat += troop.cost;
      raids++;
      expect(troop.target).toBe(0);
    }
    stepWorld(world);
  }
  const com = world.seats[1];
  expect(world.round?.phase).toBe('combat');
  expect(com.state.expansions).toBe(1);
  expect((com.state.statistics?.sent ?? 0) > 0).toBe(true);
  expect(com.state.towers.length).toBeGreaterThanOrEqual(2);
  expect(
    com.state.towers.some((tower) => Object.values(tower.ranks).some((rank) => rank > 0)),
  ).toBe(true);
  expect(com.state.gold).toBe(
    fresh().gold - com.state.towers.reduce((sum, tower) => sum + tower.spent, 0),
  );
  expect(raids).toBeGreaterThan(0);
  expect(com.state.meat).toBe(fresh().meat - spentMeat);
  expect(world.seats[0].sequence).toBe(2);
});

test('COM cadence survives serialization and stops for defeated captains and finished matches', () => {
  const world = worldCommand(soloWithCom(), 'alice', 1, { type: 'begin' });
  stepComs(world);
  const restored = JSON.parse(JSON.stringify(world));
  for (let tick = 0; tick < 150; tick++) {
    stepComs(world);
    stepWorld(world);
    stepComs(restored);
    stepWorld(restored);
  }
  expect(restored).toEqual(world);
  world.seats[1].state.phase = 'lost';
  const eliminated = JSON.stringify(world.seats[1]);
  expect(stepComs(world)).toBe(false);
  expect(JSON.stringify(world.seats[1])).toBe(eliminated);
  stepWorld(world);
  expect(world.round?.phase).toBe('finished');
  expect(stepComs(world)).toBe(false);
});

test('COM policy respects resources, traffic limits, and targets other COMs in free-for-all', () => {
  let world = worldCommand(soloWithCom(), 'alice', 1, { type: 'add-com' });
  world = worldCommand(world, 'alice', 2, { type: 'begin' });
  world.round = { phase: 'combat', remaining: 0 };
  const com = world.seats[1];
  com.state.phase = 'combat';
  com.state.gold = 0;
  com.com!.raidIn = 0;
  world.seats[0].state.phase = 'lost';
  const raid = chooseComAction(world, com);
  expect(raid?.type).toBe('send');
  if (raid?.type !== 'send') {
    throw Error('Expected a raid');
  }
  expect(raid.target).toBe(2);
  world.seats[2].state.phase = 'lost';
  world.seats[0].state.phase = 'combat';
  const fallback = chooseComAction(world, com);
  expect(fallback?.type === 'send' && fallback.target).toBe(0);
  com.state.meat = 0;
  expect(chooseComAction(world, com)).toBeUndefined();
  com.state.meat = 100;
  world.flights = Array.from({ length: 3 }, (_, id) => ({
    id,
    from: 1,
    to: 0,
    unit: 'warrior',
    remaining: 1,
    count: 1,
    elapsed: 0,
    nextSpawn: 0,
  }));
  expect(chooseComAction(world, com)?.type).toBe('send');
  com.staging = Array.from({ length: 30 }, () => ({ unit: 'warrior', target: 0, cost: 1 }));
  expect(chooseComAction(world, com)).toBeUndefined();
  com.staging = [];
  world.flights = [
    { id: 1, from: 2, to: 0, unit: 'warrior', remaining: 48, count: 48, elapsed: 0, nextSpawn: 0 },
  ];
  expect(chooseComAction(world, com)).toBeUndefined();
  com.state.gold = Math.min(...towers.map((tower) => tower.cost)) - 1;
  expect(chooseComAction(world, com)).toBeUndefined();
});

function twoCaptains() {
  const world = freshWorld();
  delete world.round; // Existing independent-world save compatibility.
  return joinWorld(joinWorld(world, 'alice'), 'bob');
}

test('multiplayer placeholder tower fields do not turn other orders into tower commands', () => {
  const payload = { tower: 0, node: '', target: 0, count: 0, x: 0, y: -1, kind: '' };
  let world = twoCaptains();
  world = worldCommand(world, 'alice', 0, {
    ...payload,
    type: 'build',
    kind: 'watchtower',
  });
  expect(world.seats[0].state.towers).toHaveLength(1);
  expect(() =>
    worldCommand(world, 'alice', 1, { ...payload, type: 'recruit', kind: 'warrior' }),
  ).toThrow('Choose an opponent');
  world = worldCommand(world, 'alice', 1, { ...payload, type: 'start' });
  expect(world.seats[0].state.phase).toBe('combat');
  expect(() => worldCommand(world, 'bob', 0, { type: 'sell', tower: 999 })).toThrow(
    'Tower not found.',
  );
});

test('four permanent seats, idempotent reconnect, then spectators', () => {
  let world = freshWorld();
  for (const owner of ['alice', 'bob', 'carol', 'dave']) {
    world = joinWorld(world, owner);
  }
  expect(joinWorld(world, 'alice')).toBe(world);
  expect(joinWorld(world, 'eve')).toBe(world);
  expect(world.seats.filter((seat) => seat.owner)).toHaveLength(4);
  expect(() => worldCommand(world, 'eve', 0, { type: 'start' })).toThrow('full');
});
test('sending is paid once and rejects self targets and invalid passengers', () => {
  const world = twoCaptains();
  expect(() =>
    worldCommand(world, 'alice', 0, { type: 'send', target: 0, kind: 'warrior', count: 1 }),
  ).toThrow();
  expect(() =>
    worldCommand(world, 'alice', 0, { type: 'send', target: 1, kind: 'warrior', count: 0 }),
  ).toThrow();
  const next = worldCommand(world, 'alice', 0, {
    type: 'send',
    target: 1,
    kind: 'warrior',
    count: 2,
  });
  expect(next.seats[0].state.meat).toBe(6);
  expect(world.seats[0].state.meat).toBe(16);
  expect(next.seats[1].sequence).toBe(0);
  expect(() =>
    worldCommand(next, 'alice', 0, { type: 'send', target: 1, kind: 'warrior', count: 1 }),
  ).toThrow('changed');
});
test('airships arrive at the entrance and raids damage keeps outside neutral waves', () => {
  const world = worldCommand(twoCaptains(), 'alice', 0, {
    type: 'send',
    target: 1,
    kind: 'warrior',
    count: 2,
  });
  for (let tick = 0; tick < 70; tick++) {
    stepWorld(world);
  }
  expect(world.seats[1].state.enemies).toHaveLength(0);
  for (let tick = 0; tick < 15; tick++) {
    stepWorld(world);
  }
  expect(world.seats[1].state.enemies.length).toBeGreaterThan(0);
  expect(world.seats[1].state.enemies[0].progress).toBeLessThan(1);
  expect(world.seats[1].state.phase).toBe('prepare');
  for (let tick = 0; tick < 250; tick++) {
    stepWorld(world);
  }
  expect(world.seats[1].state.lives).toBe(18);
  expect(world.seats[1].state.wave).toBe(0);
  expect(world.flights).toHaveLength(0);
});
test('between-wave defense cannot award neutral wave income', () => {
  let world = twoCaptains();
  world = worldCommand(world, 'bob', 0, { type: 'build', kind: 'watchtower', x: 0, y: -1 });
  world = worldCommand(world, 'alice', 0, { type: 'send', target: 1, kind: 'archer', count: 1 });
  for (let tick = 0; tick < 350; tick++) {
    stepWorld(world);
  }
  expect(world.seats[1].state.gold).toBe(balance.startGold - towerDef('watchtower').cost + 8);
  expect(world.seats[1].state.wave).toBe(0);
  expect(world.seats[1].state.phase).toBe('prepare');
});

test('only the eight player soldiers can be purchased and lands with its sender identity', () => {
  expect(bevyUnits).toHaveLength(40);
  expect(recruitableUnits).toHaveLength(8);
  for (const unit of bevyUnits.filter((unit) => !unit.recruitable)) {
    expect(() =>
      worldCommand(twoCaptains(), 'alice', 0, { type: 'send', target: 1, kind: unit.id, count: 1 }),
    ).toThrow('eight recruitable');
  }
  for (const unit of recruitableUnits) {
    const initial = twoCaptains();
    initial.seats[0].state.meat = unit.meatCost;
    const world = worldCommand(initial, 'alice', 0, {
      type: 'send',
      target: 1,
      kind: unit.id,
      count: 1,
    });
    expect(world.seats[0].state.meat).toBe(0);
    expect(world.seats[0].state.recruits).toHaveLength(0);
    for (let tick = 0; tick < 85; tick++) {
      stepWorld(world);
    }
    const arrived = world.seats[1].state.enemies[0];
    expect(arrived.kind).toBe(unit.id);
    expect(arrived.captainSlot).toBe(0);
    expect(arrived.maxHealth).toBe(unit.health);
    expect(arrived.leak).toBe(unit.leak);
  }
});

test('captain names can change without replacing an owned island', () => {
  const world = joinWorld(freshWorld(), 'alice', undefined, 'Sky Captain');
  world.seats[0].state.gold = 77;
  const renamed = joinWorld(world, 'alice', undefined, 'Cloud Captain');
  expect(renamed.seats[0].name).toBe('Cloud Captain');
  expect(renamed.seats[0].state.gold).toBe(77);
  expect(world.seats[0].name).toBe('Sky Captain');
  expect(renamed.seats.filter((seat) => seat.owner)).toHaveLength(1);
});

test('new match waits for host and two players; reconnect survives and late joins spectate', () => {
  let world = joinWorld(freshWorld(), 'alice');
  expect(stepWorld(world)).toBe(false);
  expect(() => worldCommand(world, 'alice', 0, { type: 'begin' })).toThrow('two players');
  world = joinWorld(world, 'bob');
  expect(() => worldCommand(world, 'bob', 0, { type: 'begin' })).toThrow('host');
  expect(() =>
    worldCommand(world, 'alice', 0, { type: 'send', target: 1, kind: 'archer', count: 1 }),
  ).toThrow('not active');
  world = worldCommand(world, 'alice', 0, { type: 'begin' });
  expect(world.round?.phase).toBe('draft');
  expect(joinWorld(world, 'carol')).toBe(world);
  expect(joinWorld(world, 'alice')).toBe(world);
  expect(() => worldCommand(world, 'alice', 1, { type: 'start' })).toThrow('together');
});

test('construction stays open as all players draft, auto-place and launch together', () => {
  let world = freshWorld();
  for (const id of ['a', 'b', 'c', 'd']) {
    world = joinWorld(world, id);
  }
  const build = { type: 'build', kind: 'watchtower', x: 0, y: -1 } as const;
  expect(() => worldCommand(world, 'a', 0, build)).toThrow('not active');
  world = worldCommand(world, 'a', 0, { type: 'begin' });
  expect(world.round?.remaining).toBe(worldBalance.openingDraftSeconds);
  world = worldCommand(world, 'a', 1, build);
  expect(world.seats[0].state.towers).toHaveLength(1);
  expect(world.seats[0].state.phase).toBe('draft');
  const lengths = world.seats.map((s) => s.state.tiles.length);
  for (let tick = 1; tick < worldBalance.openingDraftSeconds / balance.tickSeconds; tick++) {
    stepWorld(world);
  }
  expect(world.round?.phase).toBe('draft');
  world = JSON.parse(JSON.stringify(world));
  stepWorld(world);
  world.seats.forEach((s, i) => expect(s.state.tiles.length).toBe(lengths[i] + 9));
  expect(world.round?.phase).toBe('combat');
  expect(world.seats.every((s) => s.state.phase === 'combat' && s.state.queue.length > 0)).toBe(
    true,
  );
  world = worldCommand(world, 'b', 0, build);
  expect(world.seats[1].state.towers).toHaveLength(1);
});

test('round waits for the last surviving island and does not restart eliminated islands', () => {
  let world = joinWorld(joinWorld(freshWorld(), 'a'), 'b');
  world = worldCommand(world, 'a', 0, { type: 'begin' });
  world.round = { phase: 'combat', remaining: 0 };
  world.seats[0].state.phase = 'draft';
  world.seats[1].state.phase = 'combat';
  world.seats[1].state.queue = ['turtle'];
  stepWorld(world);
  expect(world.round.phase).toBe('combat');
  world.seats[1].state.phase = 'draft';
  world.seats[1].state.enemies = [];
  world.seats[1].state.queue = [];
  stepWorld(world);
  expect(world.round.phase).toBe('draft');
  world.seats[1].state.phase = 'lost';
  stepWorld(world);
  expect(world.round.phase).toBe('finished');
  expect(() => worldCommand(world, 'b', 0, { type: 'restart' })).toThrow('not active');
});

test('captain selection validates unique identities and persists names and world-specific seeds', () => {
  let world = joinWorld(freshWorld(1234), 'alice');
  world = worldCommand(world, 'alice', 0, { type: 'add-com', kind: 'mara' });
  expect(world.seats[1].name).toBe('Mara Stoneguard');
  expect(world.seats[1].com?.captain).toBe('mara');
  expect(() => worldCommand(world, 'alice', 1, { type: 'add-com', kind: 'mara' })).toThrow(
    'available',
  );
  expect(() => worldCommand(world, 'alice', 1, { type: 'add-com', kind: 'unknown' })).toThrow(
    'available',
  );
  const another = worldCommand(joinWorld(freshWorld(9876), 'alice'), 'alice', 0, {
    type: 'add-com',
    kind: 'mara',
  });
  expect(another.seats[1].com?.seed).not.toBe(world.seats[1].com?.seed);
  const oldSeed = world.seats[1].com?.seed;
  world = worldCommand(world, 'alice', 1, { type: 'remove-com', target: 1 });
  world = worldCommand(world, 'alice', 2, { type: 'add-com', kind: 'mara' });
  expect(world.seats[1].com?.seed).not.toBe(oldSeed);
});

test('personalities prefer different openings and saved seeds vary legal placements', () => {
  const openings = new Set<string>();
  for (const captain of comCaptains) {
    const placements = new Set<string>();
    for (let seed = 1; seed <= 32; seed++) {
      const world = worldCommand(joinWorld(freshWorld(seed), 'alice'), 'alice', 0, {
        type: 'add-com',
        kind: captain.id,
      });
      world.round = { phase: 'combat', remaining: 0 };
      const seat = world.seats[1];
      seat.state.phase = 'combat';
      const action = chooseComAction(world, seat);
      expect(action?.type).toBe('build');
      if (action?.type !== 'build') {
        throw Error('Expected an opening tower');
      }
      openings.add(action.kind);
      placements.add(JSON.stringify(action));
      const before = JSON.stringify(world);
      expect(chooseComAction(world, seat)).toEqual(action);
      expect(JSON.stringify(world)).toBe(before);
      expect(() => worldCommand(world, seat.owner!, seat.sequence, action)).not.toThrow();
    }
    expect(placements.size).toBeGreaterThan(1);
  }
  expect(openings.size).toBe(3);
});

test('old COM saves gain a named captain without losing their island or resetting timers', () => {
  const world = soloWithCom();
  const seat = world.seats[1];
  seat.com = { decisionIn: 0.4, raidIn: 8 };
  seat.name = 'COM 2';
  seat.state.gold = 73;
  expect(stepComs(world)).toBe(true);
  expect(seat.name).toBe('Rook Emberwake');
  expect(seat.com.captain).toBe('rook');
  expect(seat.com.raidIn).toBe(8);
  expect(seat.state.gold).toBe(73);
  expect(stepComs(world)).toBe(false);
});

test('typed splash damage evaluates each defense once and legacy shots retain flat damage', () => {
  const state = fresh();
  state.enemies = ['turtle', 'archer', 'monk'].map((kind, index) => ({
    id: index + 1,
    kind: kind as 'turtle' | 'archer' | 'monk',
    progress: 0,
    health: 100,
    maxHealth: 100,
    cooldown: 0,
  }));
  const start = position(0, state);
  launch(
    state,
    start,
    state.enemies[0],
    { art: 'rock', speed: 4 },
    20,
    1,
    true,
    0,
    undefined,
    'blunt',
  );
  advanceProjectiles(state, 0.1);
  expect(state.enemies.map((unit) => unit.health)).toEqual([75, 83, 78]);
  launch(state, start, state.enemies[0], { art: 'arrow', speed: 7 }, 20, 0, true, 0);
  advanceProjectiles(state, 0.1);
  expect(state.enemies[0].health).toBe(55);
});

test('reference damage matrix and all imported unit types are valid', () => {
  expect(damageMatrix).toEqual({
    blunt: { armor: 1.25, agility: 0.85, mystical: 1.1 },
    pierce: { armor: 0.8, agility: 1.25, mystical: 0.9 },
    divine: { armor: 1, agility: 0.9, mystical: 1.3 },
    magic: { armor: 0.85, agility: 1.1, mystical: 1.25 },
  });
  for (const unit of bevyUnits) {
    expect(damageMatrix[unit.attackType][unit.defenseType]).toBeGreaterThan(0);
  }
});

test('match results distinguish elimination, victory and spectators', () => {
  const world = joinWorld(soloWithCom(), 'bob');
  world.round = { phase: 'combat', remaining: 0 };
  expect(matchOutcome(world, 0)).toBeUndefined();
  expect(matchOutcome(world, null)).toBeUndefined();
  world.seats[0].state.phase = 'lost';
  stepWorld(world);
  expect(matchOutcome(world, 0)).toBe('defeat');
  expect(world.round.phase).not.toBe('finished');
  world.seats[1].state.phase = 'lost';
  stepWorld(world);
  expect(world.round.phase).toBe('finished');
  expect(matchOutcome(world, 2)).toBe('victory');
  expect(matchOutcome(world, 3)).toBeUndefined();
});

test('the last human defeat stops multiple surviving COMs and freezes the result', () => {
  const world = worldCommand(soloWithCom(), 'alice', 1, { type: 'add-com' });
  world.round = { phase: 'combat', remaining: 0 };
  world.seats[0].state.phase = 'lost';
  expect(stepWorld(world)).toBe(true);
  expect(world.round.phase).toBe('finished');
  expect(matchOutcome(world, 0)).toBe('defeat');
  const result = JSON.stringify(world);
  expect(stepWorld(world)).toBe(false);
  expect(stepComs(world)).toBe(false);
  expect(JSON.stringify(world)).toBe(result);
});

// Biome permissions and persistence: these run through the same world command path as transport.
test.each(['volcano', 'ocean', 'highlands'] as const)(
  '%s: host selection is inherited by humans and COMs',
  (biome) => {
    let world = joinWorld(joinWorld(freshWorld(), 'alice'), 'bob');
    expect(() => worldCommand(world, 'bob', 0, { type: 'set-biome', kind: biome })).toThrow('host');
    expect(() => worldCommand(world, 'spectator', 0, { type: 'set-biome', kind: biome })).toThrow();
    expect(() =>
      worldCommand(world, 'alice', 0, { type: 'set-biome', kind: 'unknown-biome' }),
    ).toThrow('Unsupported');
    const original = JSON.stringify(world);
    world = worldCommand(world, 'alice', 0, { type: 'set-biome', kind: biome });
    expect(JSON.parse(original).biome).toBeUndefined();
    expect(world.biome).toBe(biome);
    expect(world.seats.every((s) => s.state.campaign === `${biome}-v1`)).toBe(true);
    expect(() => worldCommand(world, 'alice', 0, { type: 'set-biome', kind: 'sky' })).toThrow(
      'changed',
    );
    world = worldCommand(world, 'alice', 1, { type: 'add-com' });
    expect(world.seats[2].state.campaign).toBe(`${biome}-v1`);
    world = worldCommand(world, 'alice', 2, { type: 'remove-com', target: 2 });
    world = joinWorld(world, 'charlie');
    expect(world.seats[2].state.campaign).toBe(`${biome}-v1`);
    const reconnected = joinWorld(JSON.parse(JSON.stringify(world)), 'alice');
    expect(reconnected).toEqual(world);
    world = worldCommand(world, 'alice', 3, { type: 'begin' });
    expect(() => worldCommand(world, 'alice', 4, { type: 'set-biome', kind: 'sky' })).toThrow(
      'lobby',
    );
    expect(world.seats.every((s) => s.state.campaign === `${biome}-v1`)).toBe(true);
  },
);

test.each(['sky', 'volcano', 'ocean', 'highlands'] as const)(
  '%s finishes at wave twenty and awards victory to every health leader',
  (biome) => {
    let world = joinWorld(joinWorld(joinWorld(freshWorld(), 'alice'), 'bob'), 'carol');
    world = worldCommand(world, 'alice', 0, { type: 'set-biome', kind: biome });
    world = worldCommand(world, 'alice', 1, { type: 'begin' });
    world.round = { phase: 'combat', remaining: 0 };
    const active = world.seats.filter((seat) => seat.owner);
    for (const seat of active) {
      seat.state.phase = 'combat';
      seat.state.wave = worldBalance.matchWaves - 1;
      seat.state.lives = seat.slot === 1 ? 9 : 12;
      seat.state.queue = [];
      seat.state.enemies = [];
    }
    expect(() =>
      worldCommand(world, 'alice', 2, { type: 'send', target: 1, kind: 'archer', count: 1 }),
    ).toThrow('No staging capacity');
    stepWorld(world);
    for (const seat of active) {
      expect(seat.cycles).toBe(0);
      expect(seat.state.wave).toBe(worldBalance.matchWaves);
      expect(seat.state.statistics?.waves).toBe(1);
      expect(seat.state.campaign).toBe(`${biome}-v1`);
    }
    expect(world.round?.phase).toBe('finished');
    expect(matchOutcome(world, 0)).toBe('victory');
    expect(matchOutcome(world, 1)).toBe('defeat');
    expect(matchOutcome(world, 2)).toBe('victory');
    expect(stepWorld(world)).toBe(false);
  },
);

test('a saved shared match that already looped finishes before starting another wave', () => {
  let world = joinWorld(joinWorld(freshWorld(), 'alice'), 'bob');
  world = worldCommand(world, 'alice', 0, { type: 'add-com' });
  world = worldCommand(world, 'alice', 1, { type: 'begin' });
  for (const seat of world.seats.filter((seat) => seat.owner)) {
    seat.cycles = 1;
    seat.state.wave = 0;
  }
  world.seats[0].state.lives = balance.keepHealth - 1;
  world.seats[1].state.lives = balance.keepHealth - 1;
  expect(stepWorld(world)).toBe(true);
  expect(world.round?.phase).toBe('finished');
  expect(matchOutcome(world, 0)).toBe('defeat');
  expect(matchOutcome(world, 1)).toBe('defeat');
  expect(matchOutcome(world, 2)).toBe('victory');
});

test.each([8, 16])(
  '%s-seat lobbies preserve campaigns, ownership and saved capacity',
  (capacity) => {
    let world = joinWorld(freshWorld(), 'host');
    world = worldCommand(world, 'host', 0, { type: 'set-biome', kind: 'highlands' });
    world = worldCommand(world, 'host', 1, { type: 'set-capacity', count: capacity });
    expect(world.seats).toHaveLength(capacity);
    expect(world.seats.every((seat) => seat.state.campaign === 'highlands-v1')).toBe(true);
    for (let i = 1; i < capacity; i++) {
      world = joinWorld(world, `player-${i}`);
    }
    expect(joinWorld(world, 'spectator')).toEqual(world);
    expect(joinWorld(JSON.parse(JSON.stringify(world)), `player-${capacity - 1}`)).toEqual(world);
    expect(() => worldCommand(world, 'player-1', 0, { type: 'set-capacity', count: 4 })).toThrow(
      'host',
    );
    expect(() => worldCommand(world, 'host', 2, { type: 'set-capacity', count: 4 })).toThrow(
      'empty',
    );
    world = worldCommand(world, 'host', 2, { type: 'begin' });
    expect(() => worldCommand(world, 'host', 3, { type: 'set-capacity', count: 16 })).toThrow(
      'lobby',
    );
    expect(world.seats.every((seat) => seat.state.phase === 'draft')).toBe(true);
  },
);

test('capacity changes are atomic and larger lobbies can fill and remove the final COM seat', () => {
  let world = joinWorld(freshWorld(), 'host');
  const before = JSON.stringify(world);
  for (const count of [0, 5, 17, 8.5]) {
    expect(() => worldCommand(world, 'host', 0, { type: 'set-capacity', count })).toThrow();
    expect(JSON.stringify(world)).toBe(before);
  }
  world = worldCommand(world, 'host', 0, { type: 'set-capacity', count: 16 });
  world = worldCommand(world, 'host', 1, { type: 'set-capacity', count: 8 });
  expect(world.seats).toHaveLength(8);
  world = worldCommand(world, 'host', 2, { type: 'set-capacity', count: 16 });
  for (let i = 0; i < 15; i++) {
    world = worldCommand(world, 'host', i + 3, { type: 'add-com' });
  }
  expect(world.seats.filter((seat) => seat.com)).toHaveLength(15);
  expect(new Set(world.seats.map((seat) => seat.owner)).size).toBe(16);
  world = worldCommand(world, 'host', 18, { type: 'remove-com', target: 15 });
  expect(world.seats[15].owner).toBeNull();
  expect(freshWorld().seats).toHaveLength(4);
});

test('the host adds six copies of a captain with one order and no partial overflow', () => {
  let world = joinWorld(joinWorld(freshWorld(42, 16), 'host'), 'guest');
  world = worldCommand(world, 'host', 0, { type: 'set-biome', kind: 'ocean' });
  const sixMaras = { type: 'add-coms', kind: 'mara', count: 6 } as const;
  expect(() => worldCommand(world, 'guest', 0, sixMaras)).toThrow('Only the host');
  expect(() => worldCommand(joinWorld(freshWorld(), 'host'), 'host', 0, sixMaras)).toThrow(
    'larger lobby',
  );
  world = worldCommand(world, 'host', 1, sixMaras);
  const added = world.seats.filter((seat) => seat.com);
  expect(added.map((seat) => seat.slot)).toEqual([2, 3, 4, 5, 6, 7]);
  expect(added.every((seat) => seat.com?.captain === 'mara')).toBe(true);
  expect(added.every((seat) => seat.state.campaign === 'ocean-v1')).toBe(true);
  expect(new Set(added.map((seat) => seat.com?.seed)).size).toBe(6);
  expect(world.seats[0].sequence).toBe(2);
  const before = JSON.stringify(world);
  expect(() => worldCommand(world, 'host', 2, { ...sixMaras, count: 9 })).toThrow('8 seats');
  expect(() => worldCommand(world, 'host', 2, { ...sixMaras, count: 0 })).toThrow('positive');
  expect(JSON.stringify(world)).toBe(before);
  world = worldCommand(world, 'host', 2, { type: 'remove-com', target: 4 });
  expect(world.seats[4].owner).toBeNull();
  expect(world.seats.filter((seat) => seat.com)).toHaveLength(5);
});

test('shared completion holds wave numbers, income and drafts until all islands clear', () => {
  let world = joinWorld(joinWorld(freshWorld(), 'a'), 'b');
  world.round = { phase: 'combat', remaining: 0 };
  for (const seat of world.seats.filter((seat) => seat.owner)) {
    seat.state.phase = 'combat';
    seat.state.offers = [];
  }
  world.seats[1].state.queue = ['turtle'];
  const gold = world.seats[0].state.gold;
  stepWorld(world);
  expect(world.seats[0].state.phase).toBe('combat');
  expect(world.seats[0].state.wave).toBe(0);
  expect(world.seats[0].state.gold).toBe(gold);
  expect(world.seats[0].state.offers).toEqual([]);
  world = JSON.parse(JSON.stringify(world));
  world.seats[1].state.queue = [];
  world.seats[1].state.enemies = [];
  world.flights.push({
    id: 1,
    from: 0,
    to: 1,
    unit: 'archer',
    count: 1,
    remaining: 1,
    elapsed: 0,
    nextSpawn: 0,
  });
  stepWorld(world);
  expect(world.round?.phase).toBe('combat');
  expect(world.seats[0].state.gold).toBe(gold);
  world.flights = [];
  stepWorld(world);
  expect(world.round?.phase).toBe('draft');
  for (const seat of world.seats.filter((seat) => seat.owner)) {
    expect(seat.state.wave).toBe(1);
    expect(seat.state.statistics?.waves).toBe(1);
  }
  expect(world.seats[0].state.gold).toBeGreaterThan(gold);
  const awarded = world.seats[0].state.gold;
  stepWorld(world);
  expect(world.seats[0].state.gold).toBe(awarded);
});

function stagingMatch() {
  let world = joinWorld(joinWorld(joinWorld(freshWorld(), 'a'), 'b'), 'c');
  world = worldCommand(world, 'a', 0, { type: 'begin' });
  world.round = { phase: 'combat', remaining: 0 };
  for (const seat of world.seats.filter((seat) => seat.owner)) {
    seat.state.phase = 'combat';
    seat.state.meat = 10000;
    seat.state.queue = ['turtle'];
    seat.state.spawnIn = 100;
  }
  return world;
}
function nextDeparture(world: ReturnType<typeof freshWorld>) {
  world.round = { phase: 'draft', remaining: 0 };
  for (const seat of world.seats.filter((seat) => seat.owner && seat.state.phase !== 'lost')) {
    seat.state.phase = 'prepare';
    seat.state.queue = [];
    seat.state.enemies = [];
  }
  stepWorld(world);
}

test('paid mixed recruits persist beside the keep and depart exactly at the next wave start', () => {
  let world = stagingMatch();
  const meat = world.seats[0].state.meat;
  world = worldCommand(world, 'a', 1, { type: 'send', target: 1, kind: 'warrior', count: 6 });
  world = worldCommand(world, 'a', 2, { type: 'send', target: 1, kind: 'archer', count: 6 });
  expect(world.flights).toHaveLength(0);
  expect(world.seats[0].staging).toHaveLength(12);
  const cost = world.seats[0].staging!.reduce((sum, troop) => sum + troop.cost, 0);
  expect(world.seats[0].state.meat).toBe(meat - cost);
  stepWorld(world);
  expect(world.flights).toHaveLength(0);
  world = JSON.parse(JSON.stringify(world));
  nextDeparture(world);
  expect(world.flights.map((flight) => flight.count)).toEqual([10, 2]);
  expect(world.flights[0].units).toEqual([...Array(6).fill('warrior'), ...Array(4).fill('archer')]);
  expect(world.seats[0].staging).toEqual([]);
  expect(world.seats[0].state.statistics?.sent).toBe(12);
  expect(world.seats[0].state.meat).toBe(meat - cost);
  world.seats[1].state.queue = [];
  for (const flight of world.flights) {
    flight.elapsed = 8;
    flight.nextSpawn = 0;
  }
  stepWorld(world);
  expect(world.seats[1].state.enemies.map((enemy) => enemy.kind)).toEqual(['warrior', 'archer']);
  expect(world.seats[1].state.enemies.every((enemy) => enemy.captainSlot === 0)).toBe(true);
  expect(world.flights).toHaveLength(2);
});

test('staging enforces three ten-unit ships and rejects overflow without spending', () => {
  let world = stagingMatch();
  for (let i = 0; i < 3; i++) {
    world = worldCommand(world, 'a', i + 1, {
      type: 'send',
      target: 1,
      kind: 'warrior',
      count: 10,
    });
  }
  const before = JSON.stringify(world);
  expect(() =>
    worldCommand(world, 'a', 4, { type: 'send', target: 1, kind: 'archer', count: 1 }),
  ).toThrow('capacity');
  expect(JSON.stringify(world)).toBe(before);
  nextDeparture(world);
  expect(world.flights.map((flight) => flight.count)).toEqual([10, 10, 10]);
});

test('targets remain attached to purchases and eliminated targets refund before departure', () => {
  let world = stagingMatch();
  const meat = world.seats[0].state.meat;
  world = worldCommand(world, 'a', 1, { type: 'send', target: 1, kind: 'warrior', count: 1 });
  world = worldCommand(world, 'a', 2, { type: 'send', target: 2, kind: 'archer', count: 1 });
  const archerCost = world.seats[0].staging![1].cost;
  world.seats[1].state.phase = 'lost';
  nextDeparture(world);
  expect(world.flights).toHaveLength(1);
  expect(world.flights[0].to).toBe(2);
  expect(world.seats[0].state.meat).toBe(meat - archerCost);
  expect(world.seats[0].state.statistics?.meatSpent).toBe(archerCost);
  expect(world.seats[0].state.statistics?.sent).toBe(1);
});

// Exercise the same scheduler entry point used by the world module.
function speedMatch(players = 4) {
  let world = freshWorld();
  for (const owner of ['a', 'b', 'c', 'd'].slice(0, players)) {
    world = joinWorld(world, owner);
  }
  world = worldCommand(world, 'a', 0, { type: 'begin' });
  world.round = { phase: 'combat', remaining: 0 };
  for (const seat of world.seats.filter((seat) => seat.owner)) {
    seat.state.phase = 'combat';
    seat.state.queue = ['turtle'];
    seat.state.spawnIn = 1000;
  }
  return world;
}

test('speed votes unlock after thirty scheduler seconds and reject invalid or ineligible orders', () => {
  let world = speedMatch();
  expect(() => worldCommand(world, 'a', 1, { type: 'speed-vote', count: 1 })).toThrow(
    'not available',
  );
  for (let tick = 0; tick < 299; tick++) {
    advanceWorld(world);
  }
  expect(combatSpeed(world).available).toBe(false);
  advanceWorld(world);
  expect(combatSpeed(world).available).toBe(true);
  expect(() => worldCommand(world, 'watcher', 0, { type: 'speed-vote', count: 1 })).toThrow();
  expect(() => worldCommand(world, 'a', 1, { type: 'speed-vote', count: 2 })).toThrow('Choose');
  world = worldCommand(world, 'a', 1, { type: 'speed-vote', count: 1 });
  expect(combatSpeed(world).multiplier).toBe(1.75);
  expect(() => worldCommand(world, 'a', 1, { type: 'speed-vote', count: 0 })).toThrow('changed');
  world = worldCommand(world, 'a', 2, { type: 'speed-vote', count: 1 });
  expect(combatSpeed(world).voters).toEqual([0]);
  world = worldCommand(world, 'b', 0, { type: 'speed-vote', count: 1 });
  world = worldCommand(world, 'c', 0, { type: 'speed-vote', count: 1 });
  world = worldCommand(world, 'd', 0, { type: 'speed-vote', count: 1 });
  expect(combatSpeed(world).multiplier).toBe(4);
  world = worldCommand(world, 'a', 3, { type: 'speed-vote', count: 0 });
  expect(combatSpeed(world).multiplier).toBe(3.25);
  world.seats[0].state.phase = 'lost';
  expect(combatSpeed(world).multiplier).toBe(4);
  expect(() => worldCommand(world, 'a', 4, { type: 'speed-vote', count: 1 })).toThrow(
    'not available',
  );
});

test('fractional speed, votes and real-time delay survive save restoration', () => {
  let world = speedMatch();
  world.round!.combatElapsed = 30;
  world = worldCommand(world, 'a', 1, { type: 'speed-vote', count: 1 });
  advanceWorld(world); // 1.75 steps: one step and 0.75 saved credit.
  expect(world.round!.stepRemainder).toBeCloseTo(0.75);
  const restored = JSON.parse(JSON.stringify(world));
  for (let tick = 0; tick < 7; tick++) {
    advanceWorld(world);
    advanceWorld(restored);
  }
  expect(restored).toEqual(world);
  expect(world.seats[0].state.spawnIn).toBeCloseTo(1000 - 1.4);
  expect(world.seats[0].state.statistics!.seconds).toBeCloseTo(0.8);
  expect(world.round!.combatElapsed).toBeCloseTo(30.8);
  expect(joinWorld(world, 'a')).toBe(world);
  expect(combatSpeed(world).multiplier).toBe(1.75);
});

test('4x runs four identical combat, airship and COM steps while survival time stays real', () => {
  const world = worldCommand(soloWithCom(), 'alice', 1, { type: 'begin' });
  world.round = { phase: 'combat', remaining: 0, combatElapsed: 30, speedVotes: [0] };
  for (const seat of world.seats.filter((seat) => seat.owner)) {
    seat.state.phase = 'combat';
    seat.state.queue = ['turtle'];
    seat.state.spawnIn = 10;
  }
  world.seats[0].state.enemies.push({
    id: 1,
    kind: 'turtle',
    progress: 1,
    health: 1000,
    maxHealth: 1000,
    cooldown: 0,
    chill: { remaining: 2, strength: 0.3 },
    burn: { remaining: 2, dps: 3, stacks: 1 },
  });
  world.seats[0].state.towers.push({
    id: 2,
    kind: 'watchtower',
    x: 0,
    y: -1,
    ranks: {},
    cooldown: 0,
    spent: 60,
  });
  world.seats[0].state.nextId = 3;
  world.seats[1].com!.decisionIn = 100;
  world.seats[1].com!.raidIn = 100;
  world.flights.push({
    id: 1,
    from: 0,
    to: 1,
    unit: 'warrior',
    count: 1,
    remaining: 1,
    elapsed: 0,
    nextSpawn: 0,
  });
  for (const [index, unit] of recruitableUnits.entries()) {
    const ability = recruitAbility(unit.id, 100)!;
    ability.cooldown = 0;
    world.seats[1].state.enemies.push({
      id: index + 20,
      kind: unit.id,
      captainSlot: 0,
      health: 40,
      maxHealth: 100,
      progress: 1,
      cooldown: 0,
      ability,
    });
  }
  world.seats[1].state.nextId = 40;
  const ordinary = JSON.parse(JSON.stringify(world));
  for (let i = 0; i < 4; i++) {
    stepComs(ordinary);
    stepWorld(ordinary);
  }
  expect(combatSpeed(world).multiplier).toBe(4);
  advanceWorld(world);
  expect(world.flights).toEqual(ordinary.flights);
  expect(world.seats[0].state.enemies[0].burn!.remaining).toBeCloseTo(1.6);
  expect(world.seats[0].state.towers[0].casts).toBeGreaterThan(0);
  expect(world.seats[1].com).toEqual(ordinary.seats[1].com);
  for (const seat of world.seats.filter((seat) => seat.owner)) {
    expect(seat.state.statistics!.seconds).toBeCloseTo(0.1);
    ordinary.seats[seat.slot].state.statistics.seconds = seat.state.statistics!.seconds;
    expect(seat.state).toEqual(ordinary.seats[seat.slot].state);
  }
});

test('combat speed never consumes planning time, and the next wave starts without votes', () => {
  const world = speedMatch(2);
  world.round = { phase: 'combat', remaining: 0, combatElapsed: 30, speedVotes: [0, 1] };
  for (const seat of world.seats) {
    seat.state.queue = [];
  }
  advanceWorld(world);
  expect(world.round).toEqual({ phase: 'draft', remaining: 10 });
  expect(combatSpeed(world).multiplier).toBe(1);
  expect(() => worldCommand(world, 'a', 1, { type: 'speed-vote', count: 1 })).toThrow(
    'not available',
  );
  advanceWorld(world);
  expect(world.round.remaining).toBeCloseTo(9.9);
  world.round.remaining = 0;
  advanceWorld(world);
  expect(world.round).toEqual({ phase: 'combat', remaining: 0 });
  expect(combatSpeed(world).available).toBe(false);
  expect(combatSpeed(world).remaining).toBe(30);
});

test('a saved preparation round starts on the next tick and dispatches staged troops', () => {
  let world = stagingMatch();
  world = worldCommand(world, 'a', 1, { type: 'send', target: 1, kind: 'warrior', count: 1 });
  world.round = { phase: 'prepare', remaining: 19 };
  for (const seat of world.seats.filter((seat) => seat.owner)) {
    seat.state.phase = 'prepare';
    seat.state.queue = [];
  }
  world = JSON.parse(JSON.stringify(world));
  stepWorld(world);
  expect(world.round).toEqual({ phase: 'combat', remaining: 0 });
  expect(world.flights).toHaveLength(1);
  expect(world.seats[0].staging).toEqual([]);
});

test('withdrawing with fractional credit pending keeps the survival clock at real time', () => {
  let world = speedMatch();
  world.round!.combatElapsed = 30;
  world = worldCommand(world, 'a', 1, { type: 'speed-vote', count: 1 });
  advanceWorld(world);
  world = worldCommand(world, 'a', 2, { type: 'speed-vote', count: 0 });
  advanceWorld(world);
  expect(combatSpeed(world).multiplier).toBe(1);
  expect(world.seats[0].state.statistics!.seconds).toBeCloseTo(0.2);
});

test('recruitment display stacks unit types across targets without changing purchases', () => {
  const world = stagingMatch();
  const seat = world.seats[0];
  seat.staging = [
    { unit: 'warrior', target: 1, cost: 5 },
    { unit: 'warrior', target: 2, cost: 5 },
    { unit: 'warrior', target: 1, cost: 5 },
    { unit: 'archer', target: 2, cost: 2 },
  ];
  const before = JSON.stringify(seat.staging);
  const stacks = recruitmentStacks(seat);
  expect(stacks.map(({ unit, count }) => ({ unit, count }))).toEqual([
    { unit: 'warrior', count: 3 },
    { unit: 'archer', count: 1 },
  ]);
  expect(JSON.stringify(seat.staging)).toBe(before);
  seat.staging = seat.staging.filter((troop) => troop.unit === 'archer');
  expect(recruitmentStacks(seat)[0].slot).toBe(stacks[1].slot);
});

test('recruit wave scaling remains useful through wave twenty and campaign rollover', () => {
  expect(scaledRecruitStats('warrior', 1).health).toBe(32);
  expect(scaledRecruitStats('warrior', 2).health).toBe(44);
  expect(scaledRecruitStats('warrior', 3).health).toBe(65);
  expect(scaledRecruitStats('warrior', 4).health).toBe(102);
  expect(scaledRecruitStats('warrior', 10).health).toBe(330);
  expect(scaledRecruitStats('warrior', 20).health).toBe(924);
  expect(scaledRecruitStats('king', 20).health).toBe(2955);
  expect(scaledRecruitStats('warrior', 21).health).toBeGreaterThan(
    scaledRecruitStats('warrior', 20).health,
  );
  expect(scaledRecruitStats('warrior', 100).speed).toBe(scaledRecruitStats('warrior', 31).speed);
  const world = stagingMatch();
  const seat = world.seats[0];
  seat.state.wave = 19;
  expect(recruitDepartureWave(world, seat)).toBe(21);
  seat.cycles = 1;
  seat.state.wave = 0;
  world.round!.phase = 'draft';
  expect(recruitDepartureWave(world, seat)).toBe(21);
});

test('next-wave recruit preview matches frozen mixed-flight arrivals after restore', () => {
  let world = stagingMatch();
  for (const seat of world.seats.filter((seat) => seat.owner)) {
    seat.state.wave = 18;
  }
  const departure = recruitDepartureWave(world, world.seats[0]);
  expect(departure).toBe(20);
  const preview = scaledRecruitStats('warrior', departure);
  world = worldCommand(world, 'a', 1, { type: 'send', target: 1, kind: 'warrior', count: 1 });
  world = worldCommand(world, 'a', 2, { type: 'send', target: 1, kind: 'king', count: 1 });
  for (const seat of world.seats.filter((seat) => seat.owner)) {
    seat.state.wave = 19;
  }
  nextDeparture(world);
  expect(world.flights[0].recruitWave).toBe(departure);
  expect(world.flights[0].recruitStats?.warrior).toEqual(preview);
  const king = world.flights[0].recruitStats!.king;
  world = JSON.parse(JSON.stringify(world));
  // Arrival cannot adopt a different wave if another snapshot/state change occurs in transit.
  world.seats[0].state.wave = 0;
  world.seats[1].state.wave = 0;
  world.flights[0].elapsed = 8;
  world.seats[1].state.queue = [];
  stepWorld(world);
  const warrior = world.seats[1].state.enemies[0];
  expect(warrior.maxHealth).toBe(preview.health);
  expect(warrior.raidSpeed).toBe(preview.speed);
  expect(warrior.progress).toBeCloseTo(preview.speed * 0.1);
  world.flights[0].nextSpawn = 0;
  stepWorld(world);
  const landedKing = world.seats[1].state.enemies.find((enemy) => enemy.kind === 'king')!;
  expect(landedKing.maxHealth).toBe(king.health);
  expect(landedKing.raidSpeed).toBe(king.speed);
  expect(landedKing.leak).toBe(3);
  expect(landedKing.reward).toBe(30);
});
