import { spawn, type ChildProcess } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { cleanupWorlds } from '../scripts/lib/world-cleanup';
import { configureWorldReporting, databaseIdentity } from '../scripts/lib/world-reporting';

const coordinator = 'tiled-offline';
const loopback = '127.0.0.1';

async function request(host: string, path: string, init: RequestInit = {}) {
  const response = await fetch(`${host}/v1/${path}`, {
    ...init,
    redirect: 'error',
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) {
    throw Error(`Local ${path} failed (${response.status})`);
  }
  return response;
}

// The publisher is never sent over IPC. The captain's identity belongs to the
// save directory, not the current port, browser cache or application install.
async function identity(host: string, path: string) {
  try {
    return await readFile(path, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      throw error;
    }
  }
  const response = await request(host, 'identity', { method: 'POST' });
  const { token } = (await response.json()) as { token: string };
  if (!token) {
    throw Error('Missing local identity');
  }
  await writeFile(path, token, { flag: 'wx', mode: 0o600 });
  return token;
}

async function startProcess(
  executable: string,
  data: string,
  onSpawn: (child: ChildProcess) => void,
) {
  await mkdir(data, { recursive: true, mode: 0o700 });
  // This is a private game instance. Modules have no reason to contact the Internet.
  // The INFO startup line announces the port chosen by the OS.
  await writeFile(
    join(data, 'config.toml'),
    '[module-http]\nenabled = false\n[logs]\nlevel = "INFO"\n',
    {
      mode: 0o600,
    },
  );
  const child = spawn(
    executable,
    [
      'start',
      '--listen-addr',
      `${loopback}:0`,
      '--data-dir',
      data,
      '--jwt-pub-key-path',
      join(data, 'public.pem'),
      '--jwt-priv-key-path',
      join(data, 'private.pem'),
      '--non-interactive',
    ],
    { cwd: data, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] },
  );
  onSpawn(child);
  // Port zero lets the OS reserve a free port without a check/bind race.
  // Read only this child's announcement. Never probe or take over another server.
  return new Promise<string>((resolve, reject) => {
    const timer = setTimeout(() => reject(Error('Local server startup timed out')), 30_000);
    const failed = (error: Error) => {
      clearTimeout(timer);
      reject(error);
    };
    child.on('error', failed);
    child.once('exit', (code) => failed(Error(`Local server exited (${code})`)));
    for (const stream of [child.stdout, child.stderr]) {
      const lines = createInterface({ input: stream });
      lines.on('line', (line) => {
        const match = /Starting SpacetimeDB listening on 127\.0\.0\.1:(\d+)/.exec(line);
        if (match) {
          clearTimeout(timer);
          resolve(`http://${loopback}:${Number(match[1])}`);
        }
      });
    }
  });
}

export class OfflineServer {
  private child?: ChildProcess;
  private startup?: Promise<{ uri: string; database: string; token: string }>;
  private host = '';
  private authorization = '';
  private prefix = '';

  constructor(
    private readonly resources: string,
    private readonly data: string,
  ) {}

  connect() {
    this.startup ??= this.launch().catch(async (error: unknown) => {
      await this.stop();
      throw error;
    });
    return this.startup;
  }

  private async launch() {
    const binary =
      process.platform === 'win32' ? 'spacetimedb-standalone.exe' : 'spacetimedb-standalone';
    this.host = await startProcess(join(this.resources, binary), this.data, (child) => {
      this.child = child;
      child.once('exit', () => {
        if (this.child === child) {
          this.child = undefined;
          this.startup = undefined;
        }
      });
    });
    this.authorization = `Bearer ${await identity(this.host, join(this.data, 'publisher.token'))}`;
    const token = await identity(this.host, join(this.data, 'captain.token'));
    await this.publishIfMissing(coordinator, 'coordinator.js');
    this.prefix = (await databaseIdentity(this.host, coordinator)).slice(0, 12);
    return { uri: this.host.replace('http:', 'ws:'), database: coordinator, token };
  }

  private async publishIfMissing(database: string, bundle: string) {
    const path = `database/${database}`;
    const response = await fetch(`${this.host}/v1/${path}/identity`, {
      signal: AbortSignal.timeout(10_000),
      redirect: 'error',
    });
    if (response.ok) {
      return;
    }
    if (response.status !== 404) {
      throw Error(`Local database lookup failed (${response.status})`);
    }
    await request(this.host, `${path}?host_type=Js`, {
      method: 'PUT',
      headers: { Authorization: this.authorization, 'Content-Type': 'application/octet-stream' },
      body: new Uint8Array(await readFile(join(this.resources, bundle))),
    });
  }

  async provision(id: number) {
    const { uri, token } = await this.connect();
    const directory = `database/${coordinator}`;
    await request(this.host, `${directory}/call/authorize_provision`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify([id]),
    });
    const result = await request(this.host, `${directory}/sql`, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: `SELECT database, status FROM session WHERE id = ${id}`,
    });
    const [{ rows }] = (await result.json()) as { rows: [string, string][] }[];
    const [database, status] = rows[0] ?? [];
    if (database !== `tile-td-${this.prefix}-${id}` || status !== 'pending') {
      throw Error('Invalid offline session');
    }
    const finish = (ready: boolean) =>
      request(this.host, `${directory}/call/provision_result`, {
        method: 'POST',
        headers: { Authorization: this.authorization, 'Content-Type': 'application/json' },
        body: JSON.stringify([id, ready, uri]),
      });
    try {
      await this.publishIfMissing(database, 'world.js');
      await configureWorldReporting(this.host, coordinator, database, id, this.authorization, true);
      await finish(true);
    } catch (error) {
      await finish(false);
      throw error;
    }
  }

  async cleanup(id: number) {
    await this.connect();
    await cleanupWorlds(this.authorization, id, { host: this.host, coordinator });
  }

  async stop() {
    const child = this.child;
    this.startup = undefined;
    if (!child || child.exitCode !== null || child.signalCode !== null) {
      return;
    }
    await new Promise<void>((resolve) => {
      const timer = setTimeout(() => child.kill('SIGKILL'), 4_000);
      child.once('close', () => {
        clearTimeout(timer);
        resolve();
      });
      child.kill(process.platform === 'win32' ? 'SIGTERM' : 'SIGINT');
    });
  }
}
