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
  let report: ((value: GameLoadProgress) => void) | undefined;
  let fraction = 0;
  // Download and decode behind the harbor. Only create a canvas and attach
  // gameplay listeners after Join, once per page even across world switches.
  const prepare = () =>
    Promise.all([
      import('./game-runtime'),
      import('./preload').then(({ prepareArt, prepareSounds }) => {
        void prepareSounds();
        return prepareArt((value) => {
          fraction = value;
          report?.({ stage: 'assets', progress: value });
        });
      }),
    ]);
  let pending: ReturnType<typeof prepare> | undefined;
  new SessionMenu(store, (progress) => {
    report = progress;
    if (fraction) {
      progress({ stage: 'assets', progress: fraction });
    }
    runtime ??= new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(() => reject(Error(t('loading.failed'))), 120_000);
      pending ??= prepare();
      void pending
        .then(([{ startGame }, art]) => {
          progress({ stage: 'scene' });
          return startGame(store, art, tutorial);
        })
        .then(resolve, reject)
        .finally(() => {
          report = undefined;
          window.clearTimeout(timeout);
        });
    });
    return runtime;
  });
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  if (!connection?.saveData) {
    pending = prepare();
    // A speculative failure (e.g. transient loss of network) gets a fresh attempt on Join.
    void pending.catch(() => {
      if (!runtime) {
        pending = undefined;
        fraction = 0;
      }
    });
  }
}
