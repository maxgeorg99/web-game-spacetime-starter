import { localizeDocument, t } from './i18n';
import './style.css';
import './responsive.css';
localizeDocument();
// Keep the first paint independent of the account, network and game engine.
void import('./menu-app')
  .then(({ startMenu }) => {
    startMenu();
    document.getElementById('boot-loading')!.hidden = true;
  })
  .catch((error: unknown) => {
    console.error('Menu startup failed', error);
    document.getElementById('boot-message')!.textContent = t('loading.failed');
    document.getElementById('boot-loading')!.classList.add('loading-failed');
  });
