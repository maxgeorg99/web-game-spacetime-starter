import { expect, test, spyOn } from 'bun:test';
import { cleanupWorlds, eligibleWorld } from '../scripts/lib/world-cleanup';
import { idleWorldMicros } from '../shared/config/lifecycle';

const identity = 'c20012345678' + '0'.repeat(52);
const name = (id: number) => `tile-td-${identity.slice(0, 12)}-${id}`;
const now = 1_800_000_000_000;
const cutoff = (now - 120_000) * 1000;

test('only retired worlds from this coordinator past the result grace period are eligible', () => {
  expect(idleWorldMicros).toBe(86_400_000_000n);
  expect(eligibleWorld([1, name(1), 'finished', [cutoff]], identity, now)).toBe(true);
  expect(eligibleWorld([1, name(1), 'finished', [cutoff + 1]], identity, now)).toBe(false);
  for (const status of ['ready', 'pending', 'failed']) {
    expect(eligibleWorld([1, name(1), status, [1]], identity, now)).toBe(false);
  }
  for (const database of [name(2), 'tile-td-c20011111111-1', 'tiled-tower-defense']) {
    expect(eligibleWorld([1, database, 'finished', [1]], identity, now)).toBe(false);
  }
});

test('a failed delete keeps the row for retry while missing databases are reconciled', async () => {
  const calls: string[] = [];
  let retry = false;
  const mock = spyOn(globalThis, 'fetch').mockImplementation((async (input, init) => {
    const url = String(input);
    if (url.endsWith('/identity')) {
      return new Response(identity);
    }
    if (url.endsWith('/sql')) {
      return Response.json([
        {
          rows: [
            [1, name(1), 'finished', [1]],
            [2, name(2), 'finished', [1]],
            [3, name(3), 'ready', [1]],
          ],
        },
      ]);
    }
    if (init?.method === 'DELETE') {
      const database = url.split('/').pop()!;
      calls.push(database);
      return new Response(null, { status: database === name(2) ? 404 : retry ? 200 : 503 });
    }
    if (url.endsWith('/call/remove_session')) {
      calls.push(String(init?.body));
      return new Response(null);
    }
    throw Error('Unexpected request');
  }) as typeof fetch);
  try {
    const failure = await cleanupWorlds('Bearer test').catch((error: Error) => error.message);
    expect(failure).toBe('Incomplete world cleanup');
    expect(calls).toEqual([name(1), name(2), '[2]']);
    calls.length = 0;
    retry = true;
    expect(await cleanupWorlds('Bearer test', 1)).toBe(1);
    expect(calls).toEqual([name(1), '[1]']);
  } finally {
    mock.mockRestore();
  }
});
