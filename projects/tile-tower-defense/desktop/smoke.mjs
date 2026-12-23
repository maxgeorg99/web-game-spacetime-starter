// Launch the installed binary, not a development server. All writes are
// directed at an isolated profile. No online world is created or modified.
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, realpath, rm, writeFile, unlink } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { _electron as electron } from 'playwright-core';

const dist = resolve(import.meta.dirname, 'dist');
const upload = join(dist, 'upload');
const profile = await realpath(await mkdtemp(join(tmpdir(), 'tiled-smoke-')));
const manifest = await readFile(join(upload, '.itch.toml'), 'utf8');
const entry = manifest.match(/^path = "([^"]+)"$/m)[1];
const executablePath =
  process.platform === 'darwin'
    ? join(upload, entry, 'Contents', 'MacOS', 'Tiled Tower Defense')
    : join(upload, entry);
const worldName = 'Offline archipelago';
const live = process.argv.includes('--online');
const captain = 'Ada';
const errors = [];
let application, page;
let host;
let database;
const blocker = createServer((socket) => socket.destroy());
const shots = join(dist, 'smoke');
await mkdir(shots, { recursive: true });

async function launch(retry = false) {
  const data = retry ? join(profile, 'failed-start') : profile;
  const args = [
    `--user-data-dir=${data}`,
    '--lang=en-US',
    '--disable-gpu',
    ...(live
      ? []
      : [
          '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost',
          '--proxy-server=http://127.0.0.1:9',
        ]),
  ];
  application = await electron.launch({ executablePath, args, timeout: 60_000 });
  page = await application.firstWindow();
  page.setDefaultTimeout(30_000);
  page.on('pageerror', (error) => {
    errors.push(error.message);
    console.warn('Renderer exception:', error.message.slice(0, 180));
  });
  page.on('requestfailed', (request) =>
    console.warn(request.url().split('?')[0], request.failure()?.errorText),
  );
  page.on('websocket', (socket) => console.log('Socket', socket.url().split('?')[0]));
  page.on('console', (message) => {
    if (['error', 'warning'].includes(message.type()))
      console.warn(message.text().split('?')[0].slice(0, 250));
  });
  assert.equal(await application.evaluate(({ app }) => app.isPackaged), true);
  assert.equal(
    await realpath(await application.evaluate(({ app }) => app.getPath('userData'))),
    data,
  );
  if (retry) {
    await page.waitForSelector('#coordinator-retry:visible');
    assert.equal(await page.isVisible('#session-create-open'), false);
    await unlink(join(data, 'offline'));
    await click('#coordinator-retry');
  }
  await harbor();
  assert.equal(await page.evaluate(() => typeof window.require), 'undefined');
  assert.equal(await page.isVisible('#captain-sign-in'), false);
  console.log(
    live ? 'Offline harbor ready.' : 'Offline harbor ready with external DNS and HTTPS blocked.',
  );
}

const screenshot = (name) =>
  page.screenshot({ path: join(shots, name + '.png'), animations: 'disabled', timeout: 5000 });
const click = (selector) => page.locator(selector).click();
const row = () => page.locator('.session-row').filter({ hasText: worldName });
async function harbor() {
  await page.waitForURL('tiled://offline/index.html');
  await page.waitForSelector('[data-source="offline"][aria-pressed=true]');
  console.log('Opening offline directory…');
  await page.waitForSelector('#session-create-open:enabled, #menu-error:not(:empty)', {
    timeout: 30_000,
  });
  assert.equal(await page.textContent('#menu-error'), '');
  assert.equal(await page.isVisible('#menu-status'), false);
  const uri = await page.evaluate(async () => (await window.tiledDesktop.local.connect()).uri);
  assert.match(uri, /^ws:\/\/127\.0\.0\.1:\d+$/);
  host = uri.replace('ws:', 'http:');
  console.log('Connected to local directory.');
}

async function query(db, sql) {
  const response = await fetch(`${host}/v1/database/${db}/sql`, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain' },
    body: sql,
    signal: AbortSignal.timeout(5000),
  });
  assert.equal(response.status, 200);
  return (await response.json())[0].rows[0];
}

async function state() {
  const [revision, data] = await query(database, 'SELECT revision, state FROM world WHERE id = 1');
  return { revision, ...JSON.parse(data) };
}

async function joinWorld() {
  await row().locator('button:enabled').click();
  await page.waitForSelector('body[data-screen=game] canvas', { timeout: 65_000 });
}

async function leave() {
  if (!(await page.isVisible('#sessions-open'))) await click('.settings > summary');
  await click('#sessions-open');
  await row().waitFor();
}

try {
  await launch();
  assert.equal(await page.locator('.session-row').count(), 0);
  await screenshot('harbor');
  await page.fill('#captain-name', captain);
  await click('#session-create-open');
  await page.fill('#session-name', worldName);
  await click('#session-create');
  await joinWorld();
  [database] = await query('tiled-offline', 'SELECT database FROM session WHERE id = 1');
  assert.match(database, /^tile-td-[a-f0-9]{12}-1$/);
  await click('#capacity-open');
  await click('[data-mode=coop]');
  await click('[data-fill]');
  await page.waitForSelector('[data-remove]:enabled');
  await click('[data-done]');
  await click('#start:enabled');
  await page.waitForSelector('#capacity-open', { state: 'hidden' });
  await screenshot('match');
  await leave();
  await delay(700);
  const saved = await state();
  assert.equal(saved.round.phase, 'draft');
  assert.equal(saved.seats.filter((seat) => seat.owner).length, 4);
  await delay(1000);
  assert.equal((await state()).revision, saved.revision, 'Local match advanced in the harbor');
  await screenshot('saved');
  console.log('Created a Team game, started the draft, and verified pause on leave.');

  await click('[data-source=online]');
  await page.waitForURL('tiled://online/index.html');
  if (live) {
    await page.waitForSelector('#session-create-open:enabled');
    await screenshot('online');
    console.log('Connected to the live directory as a guest. Simulating connection loss.');
    await page.context().setOffline(true);
  }
  await page.waitForSelector('#coordinator-retry:visible');
  assert.equal(await page.evaluate(() => !!window.tiledDesktop.local), false);
  assert.equal(await page.isVisible('#menu-status'), false);
  assert.equal(await row().count(), 0);
  await screenshot('disconnected');
  await click('[data-source=offline]');
  if (live) await page.context().setOffline(false);
  await harbor();
  await row().waitFor();
  console.log('Online is unreachable. The offline switch and save still work.');

  await application.close();
  application = undefined;
  // Occupy the old port on relaunch to prove both shutdown and port independence.
  const port = Number(new URL(host).port);
  blocker.listen(port, '127.0.0.1');
  await once(blocker, 'listening');
  await launch();
  assert.notEqual(Number(new URL(host).port), port);
  assert.equal(await page.inputValue('#captain-name'), captain);
  await row().waitFor();
  assert.equal((await state()).revision, saved.revision);
  await joinWorld();
  await delay(700);
  const resumed = await state();
  assert.ok(resumed.revision > saved.revision);
  assert.equal(resumed.seats[0].owner, saved.seats[0].owner);
  await screenshot('resumed');
  console.log('Resumed the same captain and running match on a different port.');
  // Quit directly from gameplay, without returning to the harbor first.
  await application.close();
  application = undefined;
  await launch();
  await row().waitFor();
  await delay(800);
  const afterQuit = await state();
  await delay(1000);
  assert.equal(
    (await state()).revision,
    afterQuit.revision,
    'Match advanced after quitting from play',
  );
  assert.equal(afterQuit.seats[0].owner, saved.seats[0].owner);
  console.log('The match also stays paused after quitting directly from play.');
  await application.close();
  application = undefined;
  // A file in place of a data directory must produce an actionable error.
  // Use a separate empty profile, leaving the verified save untouched.
  await mkdir(join(profile, 'failed-start'));
  await writeFile(join(profile, 'failed-start', 'offline'), '');
  await launch(true);
  console.log('Recovered from a blocked local save directory using Retry.');
  assert.deepEqual(errors, []);
} catch (error) {
  if (page && !page.isClosed()) {
    await screenshot('failure').catch(() => {});
    console.error(
      await page
        .locator('body')
        .innerText({ timeout: 3000 })
        .then((text) => text.slice(0, 450))
        .catch(() => 'No rendered page'),
    );
  }
  throw error;
} finally {
  if (blocker.listening) blocker.close();
  if (application) await application.close();
  await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
}
