import { localizeDocument, t } from './i18n';
import { version } from '../package.json';
import { accountAuth } from '../shared/config/auth';
import { desktop } from './desktop';
import './style.css';
import './responsive.css';
import './warcraftcn.css';
import './team.css';
import './harbor-warcraftcn.css';
localizeDocument();
const release = `v${version.replace(/\.0$/, '')}`;
const notesOrigin = desktop || import.meta.env.DEV ? location.href : accountAuth.productionOrigin;
document.querySelectorAll<HTMLAnchorElement>('[data-patch-notes]').forEach((link) => {
  link.href = new URL(`/patch-notes/#${release}`, notesOrigin).href;
  link.querySelector('[data-game-version]')!.textContent = release;
});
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
