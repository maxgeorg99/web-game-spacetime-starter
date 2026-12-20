import { gameAssets } from './scripts/lib/game-assets';
import { defineConfig, type Plugin } from 'vite';
import { resolve } from 'node:path';
import { readReleases } from './scripts/lib/patch-notes';
import { renderPatchNotes } from './scripts/lib/render-patch-notes';

function patchNotes(): Plugin {
  return {
    name: 'patch-notes',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = req.url?.split('?')[0];
        if (path !== '/patch-notes/' && path !== '/patch-notes') {
          next();
          return;
        }
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.end(renderPatchNotes(readReleases()));
      });
    },
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'patch-notes/index.html',
        source: renderPatchNotes(readReleases()),
      });
    },
  };
}

export default defineConfig({
  plugins: [patchNotes(), gameAssets()],
  base: './',
  build: {
    target: 'es2022',
    rollupOptions: {
      input: {
        game: resolve(import.meta.dirname, 'index.html'),
        signin: resolve(import.meta.dirname, 'auth/index.html'),
        callback: resolve(import.meta.dirname, 'auth/callback.html'),
        androidCallback: resolve(import.meta.dirname, 'auth/android.html'),
      },
    },
  },
});
