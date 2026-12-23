import {
  app,
  BrowserWindow,
  ipcMain,
  net,
  protocol,
  session,
  type IpcMainEvent,
  type IpcMainInvokeEvent,
} from 'electron';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { OfflineServer } from './offline';
import type { WorldSource } from '../shared/desktop';

const page = (source: WorldSource) => `tiled://${source}/index.html`;
const web = join(app.getAppPath(), 'web');
let source: WorldSource = 'offline';
let loopback = '';
let game: BrowserWindow;
let closing = false;

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'tiled',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
]);
app.commandLine.appendSwitch('disable-background-networking');
app.commandLine.appendSwitch('disable-component-update');

function installProtocol() {
  const local = 'http://127.0.0.1:* ws://127.0.0.1:*';
  const online =
    'https://*.spacetimedb.com wss://*.spacetimedb.com https://tiled-tower-defense.vercel.app/api/provision';
  const avatars =
    'https://*.googleusercontent.com https://cdn.discordapp.com https://media.discordapp.net';
  protocol.handle('tiled', async (request) => {
    const url = new URL(request.url);
    if (url.hostname !== source || request.method !== 'GET') {
      return new Response(null, { status: 403 });
    }
    const path = resolve(web, '.' + decodeURIComponent(url.pathname));
    const fromWeb = relative(web, path);
    if (!fromWeb || isAbsolute(fromWeb) || fromWeb.startsWith('..')) {
      return new Response(null, { status: 403 });
    }
    const file = await net.fetch(pathToFileURL(path).href);
    const headers = new Headers(file.headers);
    const offline = source === 'offline';
    headers.set(
      'Content-Security-Policy',
      [
        "default-src 'self'",
        // The SDK compiles serializers from the bundled schema via Function().
        // Keep inline and remote scripts blocked even on the game page.
        url.pathname === '/index.html' ? "script-src 'self' 'unsafe-eval'" : "script-src 'none'",
        "style-src 'self' 'unsafe-inline'",
        `img-src 'self' data: blob: ${offline ? '' : avatars}`,
        "media-src 'self' blob:",
        "worker-src 'self' blob:",
        "object-src 'none'",
        "frame-src 'none'",
        "base-uri 'none'",
        "form-action 'none'",
        `connect-src 'self' blob: ${offline ? local : online}`,
      ].join('; '),
    );
    return new Response(file.body, { status: file.status, headers });
  });

  // CSP is static. Pin actual offline traffic to this child, including WebSockets.
  const browser = session.defaultSession;
  browser.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  browser.setPermissionCheckHandler(() => false);
  browser.webRequest.onBeforeRequest(
    { urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] },
    (details, callback) => {
      const url = new URL(details.url);
      const allowed =
        source === 'offline'
          ? !!loopback && url.host === loopback && ['ws:', 'http:'].includes(url.protocol)
          : ['wss:', 'https:'].includes(url.protocol);
      callback({ cancel: !allowed });
    },
  );
}

function isGame(event: IpcMainEvent | IpcMainInvokeEvent) {
  return (
    !closing &&
    event.sender === game.webContents &&
    event.senderFrame === game.webContents.mainFrame &&
    event.senderFrame.url === page(source)
  );
}

function installBridge(server: OfflineServer) {
  function verifyLocal(event: IpcMainInvokeEvent) {
    if (!isGame(event) || source !== 'offline') {
      throw Error('Offline game required');
    }
  }
  ipcMain.handle('local-connect', async (event) => {
    verifyLocal(event);
    const directory = await server.connect();
    verifyLocal(event);
    loopback = new URL(directory.uri).host;
    return directory;
  });
  for (const command of ['provision', 'cleanup'] as const) {
    ipcMain.handle(`local-${command}`, (event, id: number) => {
      verifyLocal(event);
      if (!Number.isSafeInteger(id) || id < 1 || id > 0xffffffff) {
        throw Error('Invalid world');
      }
      return server[command](id);
    });
  }
  ipcMain.on('select-source', (event, next: WorldSource) => {
    if (!isGame(event) || (next !== 'offline' && next !== 'online') || next === source) {
      return;
    }
    source = next;
    loopback = '';
    // A fresh origin isolates credentials and discards all pending subscriptions.
    void game.loadURL(page(source));
  });
}

async function start() {
  const server = new OfflineServer(
    join(process.resourcesPath, 'server'),
    join(app.getPath('userData'), 'offline'),
  );
  installProtocol();
  installBridge(server);
  game = new BrowserWindow({
    title: 'Tiled Tower Defense',
    width: 1366,
    height: 840,
    minWidth: 800,
    minHeight: 540,
    icon: join(web, 'art', 'keep.png'),
    backgroundColor: '#162139',
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(app.getAppPath(), 'preload.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  game.webContents.on('will-navigate', (event, url) => {
    if (url !== page(source)) {
      event.preventDefault();
    }
  });
  game.webContents.setWindowOpenHandler(({ url }) => {
    if (url.split('#')[0] === `tiled://${source}/patch-notes/`) {
      const notes = new BrowserWindow({
        parent: game,
        width: 860,
        height: 720,
        autoHideMenuBar: true,
      });
      notes.webContents.on('will-navigate', (event) => {
        event.preventDefault();
        notes.close();
      });
      notes.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
      void notes.loadURL(url.replace('/patch-notes/', '/patch-notes/index.html'));
    }
    return { action: 'deny' };
  });
  app.on('second-instance', () => {
    if (game.isMinimized()) {
      game.restore();
    }
    game.focus();
  });
  app.on('before-quit', (event) => {
    if (closing) {
      return;
    }
    event.preventDefault();
    closing = true;
    if (!game.isDestroyed()) {
      game.destroy();
    }
    void server.stop().finally(() => app.quit());
  });
  app.on('window-all-closed', () => {
    if (!closing) {
      app.quit();
    }
  });
  await game.loadURL(page(source));
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  void app.whenReady().then(start);
}
