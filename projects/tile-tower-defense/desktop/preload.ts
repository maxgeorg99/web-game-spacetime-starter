import { contextBridge, ipcRenderer } from 'electron';
import type { DesktopBridge } from '../shared/desktop';

if (location.protocol === 'tiled:' && location.pathname === '/index.html') {
  const source = location.hostname === 'offline' ? 'offline' : 'online';
  const desktop: DesktopBridge = {
    source,
    select: (next) => ipcRenderer.send('select-source', next),
    local:
      source === 'offline'
        ? {
            connect: () => ipcRenderer.invoke('local-connect'),
            provision: (id) => ipcRenderer.invoke('local-provision', id),
            cleanup: (id) => ipcRenderer.invoke('local-cleanup', id),
          }
        : undefined,
  };
  contextBridge.exposeInMainWorld('tiledDesktop', desktop);
}
