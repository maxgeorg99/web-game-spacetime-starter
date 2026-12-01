import { validateCatalog } from '../shared/config';
import { GameStore } from './store';
import { SessionMenu } from './session-menu';
import { GameplayTutorial } from './gameplay-tutorial';
import { t } from './i18n';
import type { GameLoadProgress } from './game-runtime';

export function startMenu() {
  validateCatalog();
  const store = new GameStore();
  const tutorial = new GameplayTutorial(store);
  let runtime: Promise<void> | undefined;
  new SessionMenu(store, (progress: (value: GameLoadProgress) => void) => {
    // One engine and texture cache per page, reused when switching worlds.
    runtime ??= new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(() => reject(Error(t('loading.failed'))), 120_000);
      void import('./game-runtime')
        .then(({ startGame }) => startGame(store, progress, tutorial))
        .then(resolve, reject)
        .finally(() => window.clearTimeout(timeout));
    });
    return runtime;
  });
}
