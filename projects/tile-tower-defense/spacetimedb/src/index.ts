import { teamResult } from '../../shared/game/teams';
import { statistics, type RunReport } from '../../shared/game/statistics';
import { verifiedAccountProfile } from '../../shared/config/auth';
import { matchOutcome } from '../../shared/game/outcome';
import { cleanName } from '../../shared/game/names';
import { advanceWorld } from '../../shared/game/world-clock';
import {
  freshWorld,
  joinWorld,
  applyWorldCommand,
  type WorldState,
  type WorldAction,
} from '../../shared/game/world';
import { restoreState } from '../../shared/game/save';
import { schema, table, t, SenderError, type ReducerCtx } from 'spacetimedb/server';
import { idleTickMicros, idleWorldMicros } from '../../shared/config/lifecycle';
import { ScheduleAt } from 'spacetimedb';
import { balance, validateCatalog } from '../../shared/config';
import { fresh, command } from '../../shared/game/rules';
import { advanceConstruction, step } from '../../shared/game/combat';
import type { State } from '../../shared/game/model';
import coordinator from './remote_bindings/coordinator';

// M1: bounded single-island aggregate. Split tables when multiplayer/replication requires it.
const island = table(
  { name: 'island', public: true },
  {
    owner: t.identity().primaryKey(),
    state: t.string(),
    sequence: t.u32(),
    updated: t.timestamp(),
  },
);
const clock = table(
  { name: 'clock' },
  { scheduledId: t.u64().primaryKey().autoInc(), scheduledAt: t.scheduleAt() },
);
const visitor = table({ name: 'visitor' }, { connection: t.connectionId().primaryKey() });
// Only the desktop publisher enables pause-on-leave. Hosted and development
// worlds retain their own lifecycle even when no player is connected.
const offline = table({ name: 'offline' }, { id: t.u32().primaryKey() });
const expiry = table(
  { name: 'expiry' },
  { id: t.u32().primaryKey(), deadline: t.u64(), finished: t.bool() },
);
const world = table(
  { name: 'world', public: true },
  {
    id: t.u32().primaryKey(),
    state: t.string(),
    revision: t.u32(),
    updated: t.timestamp(),
  },
);
const reportingAdministrator = table(
  { name: 'reporting_administrator' },
  { id: t.u32().primaryKey(), owner: t.identity() },
);
const reporting = table(
  { name: 'reporting' },
  {
    id: t.u32().primaryKey(),
    target: coordinator.identity(),
    lastClaimed: t.u32(),
    nextReportAt: t.u64(),
    pending: t.bool(),
    lastError: t.string(),
  },
);
const slotOutbox = coordinator.outbox.receiveWorldSlots({ name: 'slot_outbox' });
const reportDelivery = table(
  { name: 'report_delivery' },
  {
    id: t.u32().primaryKey(),
    pending: t.bool(),
    delivered: t.bool(),
    retryAt: t.u64(),
  },
);
const reportOutbox = coordinator.outbox.receiveRunReports({ name: 'report_outbox' });
const db = schema({
  visitor,
  offline,
  expiry,
  reportDelivery,
  reportOutbox,
  island,
  clock,
  world,
  reportingAdministrator,
  reporting,
  slotOutbox,
});
export default db;
type Context = ReducerCtx<typeof db.schemaType>;
const tickMicros = BigInt(balance.tickSeconds * 1_000_000);

function setClock(ctx: Context, interval?: bigint) {
  for (const timer of ctx.db.clock.iter()) {
    if (timer.scheduledAt.tag === 'Interval' && timer.scheduledAt.value.micros === interval) {
      return;
    }
    ctx.db.clock.scheduledId.delete(timer.scheduledId);
  }
  if (interval) {
    ctx.db.clock.insert({ scheduledId: 0n, scheduledAt: ScheduleAt.interval(interval) });
  }
}

// Only successful gameplay entries count. SQL probes and reporting never extend a save.
function enterWorld(ctx: Context) {
  if (ctx.db.offline.id.find(1)) {
    if (ctx.connectionId && !ctx.db.visitor.connection.find(ctx.connectionId)) {
      ctx.db.visitor.insert({ connection: ctx.connectionId });
      setClock(ctx, tickMicros);
    }
    return;
  }
  const policy = ctx.db.expiry.id.find(1);
  if (!policy) {
    if (!ctx.db.reporting.id.find(1)) {
      setClock(ctx, tickMicros);
    }
    return;
  }
  if (policy.finished) {
    return; // Results remain readable without waking the clock.
  }
  if (policy.deadline !== 0n && ctx.timestamp.microsSinceUnixEpoch >= policy.deadline) {
    throw new SenderError('This world has expired.');
  }
  if (ctx.connectionId && !ctx.db.visitor.connection.find(ctx.connectionId)) {
    ctx.db.visitor.insert({ connection: ctx.connectionId });
    ctx.db.expiry.id.update({ ...policy, deadline: 0n });
    setClock(ctx, tickMicros);
  }
}
export const disconnected = db.clientDisconnected((ctx) => {
  if (!ctx.connectionId || !ctx.db.visitor.connection.delete(ctx.connectionId)) {
    return;
  }
  if (ctx.db.visitor.count() !== 0n) {
    return;
  }
  if (ctx.db.offline.id.find(1)) {
    // Let terminal reports drain even if the player immediately closes results.
    const row = ctx.db.world.id.find(1);
    if (!row || (JSON.parse(row.state) as WorldState).round?.phase !== 'finished') {
      setClock(ctx);
    }
    return;
  }
  const policy = ctx.db.expiry.id.find(1);
  if (policy && !policy.finished) {
    ctx.db.expiry.id.update({
      ...policy,
      deadline: ctx.timestamp.microsSinceUnixEpoch + idleWorldMicros,
    });
  }
});
// Start the clock only on configuration or play so an interrupted publish stays dormant.
export const init = db.init((ctx) => {
  validateCatalog();
  ctx.db.reportingAdministrator.insert({ id: 1, owner: ctx.sender });
});

// Only the publisher recorded by init can configure the reporting target.
const configureReporting = (mode: 'development' | 'hosted' | 'desktop') =>
  db.reducer({ target: coordinator.identity() }, (ctx, { target }) => {
    if (!ctx.db.reportingAdministrator.id.find(1)?.owner.isEqual(ctx.sender)) {
      throw new SenderError('Reporting publisher only.');
    }
    const existing = ctx.db.reporting.id.find(1);
    if (existing) {
      if (!existing.target.isEqual(target)) {
        throw new SenderError('Reporting target cannot be replaced while messages may be pending.');
      }
      return;
    }
    ctx.db.reporting.insert({
      id: 1,
      target,
      lastClaimed: 5,
      nextReportAt: 0n,
      pending: false,
      lastError: '',
    });
    if (mode === 'desktop') {
      ctx.db.offline.insert({ id: 1 });
      return;
    }
    if (mode === 'hosted') {
      ctx.db.expiry.insert({
        id: 1,
        deadline: ctx.timestamp.microsSinceUnixEpoch + idleWorldMicros,
        finished: false,
      });
    }
    setClock(ctx, tickMicros);
  });
export const configure_reporting = configureReporting('development');
export const configure_hosted_reporting = configureReporting('hosted');
export const configure_desktop_reporting = configureReporting('desktop');

export const on_slot_report = db.reducer(
  { onResult: slotOutbox },
  { row: slotOutbox.rowType, result: t.result(t.unit(), t.string()) },
  (ctx, { row, result }) => {
    const config = ctx.db.reporting.id.find(1);
    if (!config || !config.target.isEqual(row.target)) {
      return;
    }
    if (row.capacity === 0 && !('err' in result)) {
      // The coordinator accepted retirement. No more simulation or reporting while awaiting DELETE.
      setClock(ctx);
      ctx.db.reporting.id.update({ ...config, pending: false });
      return;
    }
    ctx.db.reporting.id.update({
      ...config,
      pending: false,
      // A failed result is final. The scheduled tick sends a fresh snapshot after backoff.
      lastClaimed: 'err' in result ? 5 : row.claimed,
      nextReportAt: ctx.timestamp.microsSinceUnixEpoch + 30_000_000n,
      lastError: 'err' in result ? result.err.slice(0, 500) || 'Slot report failed.' : '',
    });
  },
);
export const on_run_report = db.reducer(
  { onResult: reportOutbox },
  { row: reportOutbox.rowType, result: t.result(t.unit(), t.string()) },
  (ctx, { result }) => {
    const delivery = ctx.db.reportDelivery.id.find(1);
    if (delivery) {
      ctx.db.reportDelivery.id.update({
        ...delivery,
        pending: false,
        delivered: !('err' in result),
        retryAt: ctx.timestamp.microsSinceUnixEpoch + 30_000_000n,
      });
    }
  },
);
export const join = db.reducer((ctx) => {
  if (!ctx.db.reporting.id.find(1)) {
    setClock(ctx, tickMicros);
  }
  if (ctx.db.island.owner.find(ctx.sender)) {
    return;
  }
  if (ctx.db.island.count() >= 64n) {
    throw new SenderError('Island capacity reached.');
  }
  ctx.db.island.insert({
    owner: ctx.sender,
    state: JSON.stringify(fresh()),
    sequence: 0,
    updated: ctx.timestamp,
  });
});
export const act = db.reducer(
  {
    sequence: t.u32(),
    action: t.string(),
    kind: t.string(),
    x: t.i32(),
    y: t.i32(),
    tower: t.u32(),
    node: t.string(),
  },
  (ctx, args) => {
    const row = ctx.db.island.owner.find(ctx.sender);
    if (!row) {
      throw new SenderError('Join your island first.');
    }
    if (row.sequence !== args.sequence) {
      throw new SenderError('Another command changed your island. Try again.');
    }
    try {
      const current: State = restoreState(row.state);
      let next: State;
      switch (args.action) {
        case 'build':
          next = command(current, { type: 'build', kind: args.kind, x: args.x, y: args.y });
          break;
        case 'expand':
          next = command(current, { type: 'expand', kind: args.kind, x: args.x, y: args.y });
          break;
        case 'recruit':
          next = command(current, { type: 'recruit', kind: args.kind });
          break;
        case 'upgrade':
          next = command(current, { type: 'upgrade', tower: args.tower, node: args.node });
          break;
        case 'sell':
          next = command(current, { type: 'sell', tower: args.tower });
          break;
        case 'start':
          next = command(current, { type: 'start' });
          break;
        case 'restart':
          next = command(current, { type: 'restart' });
          break;
        default:
          throw Error('Unknown command.');
      }
      ctx.db.island.owner.update({
        ...row,
        state: JSON.stringify(next),
        sequence: row.sequence + 1,
        updated: ctx.timestamp,
      });
    } catch (error) {
      throw new SenderError(error instanceof Error ? error.message : 'Invalid command.');
    }
  },
);
export const tick = db.reducer({ onSchedule: clock }, { timer: clock.rowType }, (ctx) => {
  if (!ctx.sender.isEqual(ctx.identity)) {
    throw new SenderError('Only the scheduler advances combat.');
  }
  const policy = ctx.db.expiry.id.find(1);
  const now = ctx.timestamp.microsSinceUnixEpoch;
  const config = ctx.db.reporting.id.find(1);
  const shared = ctx.db.world.id.find(1);
  const worldState: WorldState | undefined = shared ? JSON.parse(shared.state) : undefined;
  const empty = policy && policy.deadline !== 0n && worldState?.round?.phase !== 'finished';
  const idleLobby =
    empty &&
    (!shared || worldState?.round?.phase === 'lobby') &&
    now >= policy.deadline - idleWorldMicros + idleTickMicros;
  if (empty) {
    if (now >= policy.deadline && config) {
      // Lock entry before sending the terminal message. Never invent results for an abandoned game.
      setClock(ctx, idleTickMicros);
      if (!config.pending && (!config.lastError || now >= config.nextReportAt)) {
        ctx.db.slotOutbox.insert({ msgId: 0n, target: config.target, claimed: 0, capacity: 0 });
        ctx.db.reporting.id.update({ ...config, pending: true });
      }
      return;
    }
  }
  if (shared && worldState && advanceWorld(worldState)) {
    ctx.db.world.id.update({
      ...shared,
      state: JSON.stringify(worldState),
      revision: shared.revision + 1,
      updated: ctx.timestamp,
    });
  }
  const finished = worldState?.round?.phase === 'finished';
  const claimed = finished ? 0 : (worldState?.seats.filter((seat) => seat.owner).length ?? 0);
  if (finished && config && worldState) {
    if (policy && !policy.finished) {
      ctx.db.expiry.id.update({ ...policy, finished: true });
    }
    const delivery = ctx.db.reportDelivery.id.find(1);
    if (
      !delivery ||
      (!delivery.delivered &&
        !delivery.pending &&
        ctx.timestamp.microsSinceUnixEpoch >= delivery.retryAt)
    ) {
      const reports: RunReport[] = worldState.seats
        .filter((seat) => seat.owner && !seat.com)
        .map((seat) => ({
          version: 1,
          owner: seat.owner!,
          name: seat.name ?? '',
          outcome: matchOutcome(worldState, seat.slot)!,
          team: teamResult(worldState, seat.slot),
          statistics: statistics(seat.state),
          campaign: seat.state.campaign ?? 'sky-v1',
        }));
      ctx.db.reportOutbox.insert({
        msgId: 0n,
        target: config.target,
        reports: JSON.stringify(reports),
      });
      const next = { id: 1, pending: true, delivered: false, retryAt: 0n };
      if (delivery) {
        ctx.db.reportDelivery.id.update(next);
      } else {
        ctx.db.reportDelivery.insert(next);
      }
    }
  }
  if (
    config &&
    (!finished || ctx.db.reportDelivery.id.find(1)?.delivered) &&
    !config.pending &&
    (now >= config.nextReportAt ||
      (!config.lastError && (idleLobby || config.lastClaimed !== claimed)))
  ) {
    // Switch on a report boundary so slowing the clock cannot postpone a pending retry.
    if (idleLobby) {
      setClock(ctx, idleTickMicros);
    }
    ctx.db.slotOutbox.insert({
      msgId: 0n,
      target: config.target,
      claimed,
      // Reserved terminal report: only an authenticated world can retire its session.
      capacity: finished
        ? 0
        : worldState?.round && worldState.round.phase !== 'lobby'
          ? claimed
          : (worldState?.seats.length ?? 4),
    });
    ctx.db.reporting.id.update({ ...config, pending: true });
  }
  for (const row of ctx.db.island.iter()) {
    if (worldState?.seats.some((seat) => seat.owner === row.owner.toHexString())) {
      continue;
    }
    const s: State = restoreState(row.state);
    if (s.phase === 'combat') {
      step(s);
      ctx.db.island.owner.update({ ...row, state: JSON.stringify(s), updated: ctx.timestamp });
    } else if (advanceConstruction(s)) {
      ctx.db.island.owner.update({ ...row, state: JSON.stringify(s), updated: ctx.timestamp });
    } else if (
      ctx.timestamp.microsSinceUnixEpoch - row.updated.microsSinceUnixEpoch >
      86_400_000_000n
    ) {
      ctx.db.island.owner.delete(row.owner);
    }
  }
});

// The world is created lazily so publishing over an existing solo database needs no destructive reset.
export const world_join = db.reducer((ctx) => {
  enterWorld(ctx);
  const row = ctx.db.world.id.find(1);
  const current: WorldState = row
    ? JSON.parse(row.state)
    : freshWorld(Number(ctx.timestamp.microsSinceUnixEpoch & 0xffffffffn));
  const previous = ctx.db.island.owner.find(ctx.sender);
  const next = joinWorld(
    current,
    ctx.sender.toHexString(),
    previous ? restoreState(previous.state) : undefined,
  );
  if (row && next === current) {
    return;
  }
  const value = {
    id: 1,
    state: JSON.stringify(next),
    revision: (row?.revision ?? 0) + 1,
    updated: ctx.timestamp,
  };
  if (row) {
    ctx.db.world.id.update(value);
  } else {
    ctx.db.world.insert(value);
  }
});
export const world_act = db.reducer(
  {
    sequence: t.u32(),
    action: t.string(),
    kind: t.string(),
    x: t.i32(),
    y: t.i32(),
    tower: t.u32(),
    node: t.string(),
    target: t.u32(),
    count: t.u32(),
  },
  (ctx, args) => {
    const row = ctx.db.world.id.find(1);
    if (!row) {
      throw new SenderError('Join the shared world first.');
    }
    try {
      const action = { ...args, type: args.action } as WorldAction;
      // The decoded row is private to this transaction. Avoid copying a large world twice.
      const next = applyWorldCommand(
        JSON.parse(row.state),
        ctx.sender.toHexString(),
        args.sequence,
        action,
      );
      ctx.db.world.id.update({
        ...row,
        state: JSON.stringify(next),
        revision: row.revision + 1,
        updated: ctx.timestamp,
      });
    } catch (error) {
      throw new SenderError(error instanceof Error ? error.message : 'Invalid world order.');
    }
  },
);

export const world_enter = db.reducer({ name: t.string() }, (ctx, args) => {
  enterWorld(ctx);
  const jwt = ctx.senderAuth.jwt;
  const profile = jwt
    ? verifiedAccountProfile(jwt.issuer, jwt.audience, jwt.fullPayload)
    : undefined;
  let name: string;
  try {
    name = cleanName(args.name);
  } catch (error) {
    throw new SenderError(String(error));
  }
  const row = ctx.db.world.id.find(1);
  const current: WorldState = row
    ? JSON.parse(row.state)
    : freshWorld(Number(ctx.timestamp.microsSinceUnixEpoch & 0xffffffffn));
  const previous = ctx.db.island.owner.find(ctx.sender);
  const next = joinWorld(
    current,
    ctx.sender.toHexString(),
    previous ? restoreState(previous.state) : undefined,
    name,
    profile?.picture ?? '',
  );
  if (row && next === current) {
    return;
  }
  const value = {
    id: 1,
    state: JSON.stringify(next),
    revision: (row?.revision ?? 0) + 1,
    updated: ctx.timestamp,
  };
  if (row) {
    ctx.db.world.id.update(value);
  } else {
    ctx.db.world.insert(value);
  }
});
