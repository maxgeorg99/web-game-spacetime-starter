import { test, expect } from 'bun:test';
import { DbConnection } from '../src/module_bindings';
import { balance, towerDef, treeDef } from '../shared/config';
import type { State } from '../shared/game/model';
import type { WorldState } from '../shared/game/world';
const uri = process.env.TEST_SPACETIME_URI ?? 'ws://127.0.0.1:3105';
const database = process.env.TEST_SPACETIME_DB ?? 'tile-tower-defense-local';
async function connect(token?: string, targetDatabase = database) {
  return new Promise<{ conn: DbConnection; token: string }>((resolve, reject) => {
    const timeout = setTimeout(() => reject(Error('Connect timeout')), 10000);
    DbConnection.builder()
      .withUri(uri)
      .withDatabaseName(targetDatabase)
      .withToken(token)
      .onConnect((conn, _id, newToken) => {
        conn
          .subscriptionBuilder()
          .onApplied(() => {
            clearTimeout(timeout);
            resolve({ conn, token: newToken });
          })
          .onError((ctx) => {
            clearTimeout(timeout);
            reject(ctx.event);
          })
          .subscribeToAllTables();
      })
      .onConnectError((_ctx, error) => {
        clearTimeout(timeout);
        reject(error);
      })
      .build();
  });
}
const args = { sequence: 0, action: 'build', kind: 'watchtower', x: 0, y: -1, tower: 0, node: '' };
async function until(check: () => boolean, timeout = 8000) {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > timeout) {
      throw Error('State timeout');
    }
    await Bun.sleep(40);
  }
}
test('server owns commands, isolates identities, rejects replays, and reconnects during combat', async () => {
  const connections: DbConnection[] = [];
  try {
    const a = await connect();
    connections.push(a.conn);
    const b = await connect();
    connections.push(b.conn);
    await a.conn.reducers.join({});
    await b.conn.reducers.join({});
    const rowA = () => a.conn.db.island.owner.find(a.conn.identity!)!;
    const rowB = () => b.conn.db.island.owner.find(b.conn.identity!)!;
    await until(() => !!rowA() && !!rowB());
    const results = await Promise.allSettled([
      a.conn.reducers.act(args),
      a.conn.reducers.act(args),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((r) => r.status === 'rejected')).toHaveLength(1);
    await until(() => rowA().sequence === 1);
    expect(JSON.parse(rowA().state).gold).toBe(balance.startGold - towerDef('watchtower').cost);
    expect(JSON.parse(rowA().state).towers).toHaveLength(1);
    expect(JSON.parse(rowB().state).towers).toHaveLength(0);
    expect(rowB().sequence).toBe(0);
    const invalid = await Promise.allSettled([
      a.conn.reducers.act({ ...args, sequence: 1, kind: 'invalid', x: 2, y: 0 }),
    ]);
    expect(invalid[0].status).toBe('rejected');
    expect(rowA().sequence).toBe(1);
    await a.conn.reducers.act({ ...args, sequence: 1, action: 'recruit', kind: 'squire' });
    await until(() => rowA().sequence === 2);
    await a.conn.reducers.act({ ...args, sequence: 2, action: 'start' });
    await until(() => {
      const s: State = JSON.parse(rowA().state);
      return s.phase === 'combat' && s.enemies.length > 0;
    });
    const before: State = JSON.parse(rowA().state);
    expect(before.recruits).toHaveLength(1);
    const identity = a.conn.identity!.toHexString();
    a.conn.disconnect();
    const restored = await connect(a.token);
    connections.push(restored.conn);
    expect(restored.conn.identity!.toHexString()).toBe(identity);
    await until(() => !!restored.conn.db.island.owner.find(restored.conn.identity!));
    const snapshot: State = JSON.parse(
      restored.conn.db.island.owner.find(restored.conn.identity!)!.state,
    );
    expect(snapshot.towers).toHaveLength(1);
    expect(snapshot.statistics?.buildGold).toBe(50);
    expect(snapshot.statistics?.meatSpent).toBe(5);
    expect(snapshot.statistics?.partial).toBe(false);
    expect(snapshot.meat).toBe(11);
    expect(snapshot.phase).toBe('combat');
    await until(() => {
      const s: State = JSON.parse(
        restored.conn.db.island.owner.find(restored.conn.identity!)!.state,
      );
      return s.enemies.length > 1 || s.kills > 0;
    });
  } finally {
    for (const c of connections) {
      c.disconnect();
    }
  }
}, 30000);

test('COM lobby authorization and autonomous actions replicate to humans and reconnects', async () => {
  const connections: DbConnection[] = [];
  try {
    const host = await connect();
    connections.push(host.conn);
    // This integration suite must use a disposable database, never a player's saved world.
    if (host.conn.db.world.id.find(1)) {
      throw Error('COM integration requires a fresh world database.');
    }
    const guest = await connect();
    connections.push(guest.conn);
    await host.conn.reducers.worldEnter({ name: 'Host' });
    await guest.conn.reducers.worldEnter({ name: 'Guest' });
    const snapshot = () => JSON.parse(host.conn.db.world.id.find(1)!.state) as WorldState;
    await until(() => snapshot().seats.filter((seat) => seat.owner).length === 2);
    const order = { ...args, kind: 'rook', target: 0, count: 0, action: 'add-com' };
    expect((await Promise.allSettled([guest.conn.reducers.worldAct(order)]))[0].status).toBe(
      'rejected',
    );
    await host.conn.reducers.worldAct(order);
    await until(() => !!snapshot().seats[2].com);
    expect(snapshot().seats[2].name).toBe('Rook Emberwake');
    expect(snapshot().seats[2].com?.captain).toBe('rook');
    expect(
      (
        await Promise.allSettled([
          guest.conn.reducers.worldAct({ ...order, action: 'set-capacity', count: 16 }),
        ])
      )[0].status,
    ).toBe('rejected');
    await host.conn.reducers.worldAct({ ...order, sequence: 1, action: 'set-capacity', count: 16 });
    await until(() => snapshot().seats.length === 16);
    for (let slot = 3; slot < 16; slot++) {
      await host.conn.reducers.worldAct({ ...order, sequence: slot - 1 });
    }
    await until(() => snapshot().seats.every((seat) => seat.owner));
    await host.conn.reducers.worldAct({ ...order, sequence: 15, action: 'begin' });
    await until(() => snapshot().seats[2].state.expansions === 1);
    expect(
      (
        await Promise.allSettled([
          host.conn.reducers.worldAct({ ...order, sequence: 16, action: 'remove-com', target: 2 }),
        ])
      )[0].status,
    ).toBe('rejected');
    host.conn.disconnect();
    const reconnected = await connect(host.token);
    connections.push(reconnected.conn);
    await until(() => {
      const world = JSON.parse(reconnected.conn.db.world.id.find(1)!.state) as WorldState;
      return (
        world.seats[2].state.towers.length >= 2 && world.flights.some((flight) => flight.from === 2)
      );
    }, 45000);
    const world = JSON.parse(reconnected.conn.db.world.id.find(1)!.state) as WorldState;
    expect(world.seats).toHaveLength(16);
    expect(world.seats[15].state.towers.length).toBeGreaterThan(0);
    expect(world.seats[2].com).toBeDefined();
    expect(world.seats[2].state.gold).toBeLessThan(balance.startGold);
    expect(world.seats[2].state.meat).toBeLessThan(16);
    // Shared-round flights leave when drafting ends, then land.
    await until(() => {
      const current = JSON.parse(reconnected.conn.db.world.id.find(1)!.state) as WorldState;
      return current.seats.some((seat) =>
        seat.state.enemies.some(
          (fighter) => fighter.captainSlot === 2 && fighter.ability?.version === 1,
        ),
      );
    }, 12000);

    await until(() => {
      const other = JSON.parse(guest.conn.db.world.id.find(1)!.state) as WorldState;
      return other.seats[2].state.towers.length >= 2;
    });
  } finally {
    for (const connection of connections) {
      connection.disconnect();
    }
  }
}, 65000);

test('server purchases mage branches, rejects a locked capstone and replicates spell effects', async () => {
  const { conn } = await connect();
  try {
    await conn.reducers.join({});
    const row = () => conn.db.island.owner.find(conn.identity!)!;
    await until(() => !!row());
    await conn.reducers.act({ ...args, kind: 'sentinel' });
    await until(() => row().sequence === 1);
    const tower = JSON.parse(row().state).towers[0].id;
    const lockedCapstone = await Promise.allSettled([
      conn.reducers.act({ ...args, sequence: 1, action: 'upgrade', tower, node: 'frost-capstone' }),
    ]);
    expect(lockedCapstone[0].status).toBe('rejected');
    expect(row().sequence).toBe(1);
    const attunements = ['frost-attune', 'fire-attune', 'lightning-attune'];
    for (const [index, node] of attunements.entries()) {
      await conn.reducers.act({ ...args, sequence: index + 1, action: 'upgrade', tower, node });
      await until(() => row().sequence === index + 2);
    }
    const bought: State = JSON.parse(row().state);
    const spent = treeDef('sentinel')
      .nodes.filter((node) => attunements.includes(node.id))
      .reduce<number>((sum, node) => sum + node.goldCost, towerDef('sentinel').cost);
    expect(bought.gold).toBe(balance.startGold - spent);
    expect(bought.towers[0].school).toBe('lightning');
    await conn.reducers.act({ ...args, sequence: 4, action: 'start' });
    await until(() => {
      const state: State = JSON.parse(row().state);
      return state.enemies.some((enemy) => !!enemy.chill && !!enemy.burn);
    });
    expect(JSON.parse(row().state).towers[0].casts).toBeGreaterThan(0);
  } finally {
    conn.disconnect();
  }
}, 30000);

// Uses its own disposable world so the classic 16-player match can run unchanged.
const teamDatabase = process.env.TEST_SPACETIME_TEAM_DB;
const teamTest = teamDatabase ? test : test.skip;
teamTest(
  '16 Team mode clients race for land and rescues, reject friendly raids and reconnect',
  async () => {
    const clients: Awaited<ReturnType<typeof connect>>[] = [];
    try {
      const enter = async (slot: number, token?: string) => {
        const client = await connect(token, teamDatabase);
        clients.push(client);
        await client.conn.reducers.worldEnter({ name: 'Tester ' + slot });
        return client;
      };
      const host = await enter(0);
      const snapshot = (which = host) =>
        JSON.parse(which.conn.db.world.id.find(1)!.state) as WorldState;
      const act = (
        slot: number,
        action: string,
        data: Partial<typeof args & { target: number; count: number }> = {},
      ) =>
        clients[slot].conn.reducers.worldAct({
          ...args,
          sequence: snapshot().seats[slot]?.sequence ?? 0,
          action,
          target: slot,
          count: 0,
          ...data,
        });
      await until(() => !!host.conn.db.world.id.find(1));
      await act(0, 'set-mode', { kind: 'coop', count: 16 });
      await until(() => snapshot().teams?.length === 16);
      for (let i = 1; i < 17; i++) {
        await enter(i);
      }
      await until(() => snapshot().seats.every((s) => !!s.owner));
      expect(snapshot().seats[15].owner).toBe(clients[15].conn.identity!.toHexString());
      const rejected = async (p: Promise<unknown>) =>
        expect((await Promise.allSettled([p]))[0].status).toBe('rejected');
      await rejected(act(1, 'swap-teams', { target: 0, count: 8 }));
      await act(0, 'begin');
      await until(() => snapshot().round?.phase === 'draft');
      const spot = { target: 1, x: snapshot().seats[1].state.district!.x - 2, y: 0 };
      await rejected(act(16, 'build', spot));
      await rejected(act(10, 'build', spot));
      const attempts = await Promise.allSettled([act(0, 'build', spot), act(1, 'build', spot)]);
      const winner = attempts.findIndex((r) => r.status === 'fulfilled');
      expect(attempts.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      await until(() => snapshot().seats[1].state.towers.length === 1);
      const built = snapshot().seats[1].state.towers[0];
      expect(built.builder).toBe(winner);
      expect(built.constructionTicks).toBeGreaterThan(0);
      await until(() => snapshot().seats[1].state.towers[0]?.constructionTicks === undefined);
      expect(snapshot().round?.phase).toBe('draft');
      expect(snapshot().seats[1 - winner].state.gold).toBe(balance.startGold);
      expect(snapshot().seats[winner].state.gold).toBe(balance.startGold - 50);
      await rejected(act(1 - winner, 'sell', { target: 1, tower: built.id }));
      await rejected(act(0, 'send', { kind: 'archer', target: 7, count: 1 }));
      await Promise.all(
        Array.from({ length: 16 }, (_, i) =>
          act(i, 'send', { kind: 'archer', target: (i + 8) % 16, count: 2 }),
        ),
      );
      await until(() => snapshot(clients[15]).seats.every((s) => s.staging?.length === 2));
      await until(() => snapshot().seats.every((s) => s.staging?.length === 2));
      await rejected(act(3, 'send', { sequence: 0, target: 8, count: 1, kind: 'archer' }));
      // Both orders fit separately but would exceed the shared first-wave budget together.
      const competing = await Promise.allSettled(
        [3, 4].map((i) => act(i, 'send', { kind: 'archer', target: 8, count: 6 })),
      );
      expect(competing.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      await until(() => snapshot(clients[15]).seats.some((s) => s.staging?.length === 8));
      expect(
        snapshot(clients[15])
          .seats.slice(3, 5)
          .map((s) => s.state.meat)
          .sort((a, b) => a - b),
      ).toEqual([0, 12]);
      await until(() => snapshot().round?.phase === 'combat', 45_000);
      expect(snapshot().flights.length).toBe(17);
      expect(snapshot().supportsRescueChoices).toBeTrue();
      await rejected(act(0, 'reinforce', { target: 2, count: 1, kind: 'dragon' }));
      const concurrent = await Promise.allSettled([
        act(0, 'reinforce', { target: 2, count: 1, kind: 'warrior' }),
        act(1, 'reinforce', { target: 2, count: 1, kind: 'swordsman' }),
        act(2, 'build', { target: 2, x: snapshot().seats[2].state.district!.x - 2, y: 0 }),
      ]);
      expect(concurrent[2].status).toBe('fulfilled');
      expect(concurrent.slice(0, 2).filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      await until(() => snapshot(clients[15]).seats[2].state.recruits.length === 1);
      await until(() => snapshot().seats[2].state.recruits.length === 1);
      const helper = concurrent.findIndex((r) => r.status === 'fulfilled');
      const unit = helper === 0 ? 'warrior' : 'swordsman';
      expect(snapshot().seats[helper].state.meat).toBe(helper === 0 ? 6 : 9);
      expect(snapshot().seats[1 - helper].state.meat).toBe(12);
      await rejected(act(1 - helper, 'reinforce', { target: 2, count: 1, kind: '' }));
      await act(1 - helper, 'reinforce', { target: 5, count: 1, kind: '' });
      await until(() => snapshot().seats[5].state.recruits.length === 2);
      expect(snapshot().seats[5].state.recruits.map((r) => r.kind)).toEqual(['archer', 'archer']);
      clients[2].conn.disconnect();
      const restored = await enter(2, clients[2].token);
      await until(() => !!restored.conn.db.world.id.find(1));
      const resumed = snapshot(restored);
      expect(resumed.seats[2].owner).toBe(restored.conn.identity!.toHexString());
      expect(resumed.round!.rescues).toEqual([
        { from: helper, to: 2, unit },
        { from: 1 - helper, to: 5, unit: 'archer' },
      ]);
      expect(resumed.seats[2].state.towers[0].builder).toBe(2);
      expect(resumed.seats[2].state.recruits[0].rescue?.from).toBe(helper);
      expect(resumed.seats[2].state.recruits[0].kind).toBe(unit);
      await until(
        () =>
          snapshot(restored).seats.every((s) =>
            s.state.enemies.some((e) => e.captainSlot !== undefined),
          ),
        11_000,
      );
    } finally {
      for (const { conn } of clients) {
        conn.disconnect();
      }
    }
  },
  70_000,
);
