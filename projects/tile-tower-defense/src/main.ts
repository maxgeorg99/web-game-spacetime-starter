import { localizeDocument, t } from './i18n';
import { version } from '../package.json';
import { accountAuth } from '../shared/config/auth';
import './style.css';
import './responsive.css';
import './warcraftcn.css';
import './harbor-warcraftcn.css';
if (new URLSearchParams(location.search).get('ui') === 'warcraftcn') {
  document.body.dataset.uiTheme = 'warcraftcn';
}
localizeDocument();
const release = `v${version.replace(/\.0$/, '')}`;
const notesOrigin = import.meta.env.DEV ? location.origin : accountAuth.productionOrigin;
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
