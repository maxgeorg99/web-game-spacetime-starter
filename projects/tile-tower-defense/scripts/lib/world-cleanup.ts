import { resultRetentionSeconds } from '../../shared/config/lifecycle.js';
import { databaseIdentity } from './world-reporting.js';

export const host = 'https://maincloud.spacetimedb.com';
export const coordinator = 'tiled-tower-defense';
const production = { host, coordinator };

type Session = [number, string, string, [number]];

export function eligibleWorld(
  [id, database, status, timestamp]: Session,
  identity: string,
  now: number,
) {
  const micros = timestamp?.[0];
  return (
    Number.isInteger(id) &&
    id > 0 &&
    id <= 0xffffffff &&
    status === 'finished' &&
    database === `tile-td-${identity.slice(0, 12)}-${id}` &&
    Number.isSafeInteger(micros) &&
    micros > 0 &&
    now * 1000 - micros >= resultRetentionSeconds * 1_000_000
  );
}

/** Only terminal rows can be removed. Failed deletes leave their directory row for retry. */
export async function cleanupWorlds(
  admin: string,
  sessionId?: number,
  { host, coordinator } = production,
) {
  const identity = await databaseIdentity(host, coordinator);
  const directory = `${host}/v1/database/${identity}`;
  const response = await fetch(`${directory}/sql`, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain' },
    body: `SELECT id, database, status, last_activity FROM session WHERE status = 'finished'${sessionId === undefined ? '' : ` AND id = ${sessionId}`}`,
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    throw Error('Directory unavailable');
  }
  const [result] = (await response.json()) as { rows: Session[] }[];
  const now = Date.now();
  const candidates = result.rows.filter(
    (row) => (sessionId === undefined || row[0] === sessionId) && eligibleWorld(row, identity, now),
  );
  let removed = 0;
  // Bound concurrency and continue past a failed deletion so one world cannot block others.
  for (let i = 0; i < candidates.length; i += 5) {
    const batch = await Promise.allSettled(
      candidates.slice(i, i + 5).map(async ([id, database]) => {
        const deleted = await fetch(`${host}/v1/database/${database}`, {
          method: 'DELETE',
          headers: { Authorization: admin },
          signal: AbortSignal.timeout(15_000),
        });
        if (!deleted.ok && deleted.status !== 404) {
          throw Error('Cleanup interrupted');
        }
        const cleared = await fetch(`${directory}/call/remove_session`, {
          method: 'POST',
          headers: { Authorization: admin, 'Content-Type': 'application/json' },
          body: JSON.stringify([id]),
          signal: AbortSignal.timeout(15_000),
        });
        if (!cleared.ok) {
          throw Error('Directory cleanup interrupted');
        }
      }),
    );
    removed += batch.filter((r) => r.status === 'fulfilled').length;
  }
  if (removed !== candidates.length) {
    throw Error('Incomplete world cleanup');
  }
  return removed;
}
