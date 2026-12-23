import type { DesktopBridge } from '../shared/desktop';

declare global {
  interface Window {
    tiledDesktop?: DesktopBridge;
  }
}

export const desktop =
  typeof window !== 'undefined' && window.location.protocol === 'tiled:'
    ? window.tiledDesktop
    : undefined;
