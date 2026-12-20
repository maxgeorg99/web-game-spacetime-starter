import { crewResult, crest } from './crews';
import { campaignBiome } from '../shared/config/biomes';
import { teamResult } from '../shared/game/teams';
import { statisticsMarkup } from './statistics';
import { matchOutcome } from '../shared/game/outcome';
import { comCaptain } from '../shared/config/com';
import { factions } from '../shared/config/factions';
import { waves } from '../shared/config/waves';
import { worldBalance, worldIslands } from '../shared/config/world';
import { assetUrl } from './assets';
import { t } from './i18n';
import type { GameStore } from './store';

/** Replicated outcome only; the overlay remains readable even after world cleanup disconnects. */
export class ResultScreen {
  private shown = '';
  constructor(store: GameStore) {
    const dialog = document.getElementById('match-result') as HTMLDialogElement;
    const spectate = document.getElementById('result-spectate') as HTMLButtonElement;
    document.getElementById('result-sessions')!.onclick = () => {
      dialog.close();
      store.leave();
    };
    spectate.onclick = () => dialog.close();
    dialog.addEventListener('cancel', (event) => {
      if (spectate.hidden) {
        event.preventDefault();
      }
    });
    store.subscribe(() => {
      if (!store.destination) {
        this.shown = '';
        dialog.close();
        return;
      }
      if (!store.ready) {
        return;
      }
      const outcome = matchOutcome(store.world, store.ownSlot);
      if (!outcome) {
        return;
      }
      const round = store.world?.round;
      const finished = round?.phase === 'finished';
      const key = `${store.destination.database}:${outcome}:${finished}`;
      if (key === this.shown) {
        return;
      }
      this.shown = key;
      const seat = store.world!.seats[store.ownSlot!];
      dialog.dataset.outcome = outcome;
      document.getElementById('result-title')!.textContent = t(`result.${outcome}`);
      const team = teamResult(store.world!, seat.slot);
      const message = document.getElementById('result-message')!;
      const biome = campaignBiome(seat.state.campaign);
      message.textContent = team
        ? crewResult(biome, team)
        : t(
            round?.waveLimitReached
              ? 'result.waveLimit'
              : finished
                ? 'result.finished'
                : 'result.eliminated',
            { waves: worldBalance.matchWaves },
          );
      if (team) {
        message.insertAdjacentHTML('afterbegin', crest(biome, team.side));
        message.insertAdjacentHTML('beforeend', crest(biome, team.side === 'A' ? 'B' : 'A'));
      }
      document.getElementById('result-stats')!.textContent = t('result.stats', {
        waves: seat.cycles * waves.length + seat.state.wave,
        kills: team ? (seat.state.statistics?.kills ?? 0) : seat.state.kills,
      });
      document.getElementById('result-report')!.innerHTML = statisticsMarkup(seat.state.statistics);
      const portrait = document.getElementById('result-portrait') as HTMLImageElement;
      portrait.src = assetUrl(
        `art/${seat.com ? comCaptain(seat.com.captain, seat.slot).portrait : factions[worldIslands[seat.slot].faction].avatar}.png`,
      );
      portrait.alt = seat.name ?? '';
      spectate.hidden = !!finished;
      for (const other of Array.from(
        document.querySelectorAll<HTMLDialogElement>('dialog[open]'),
      )) {
        if (other !== dialog) {
          other.close();
        }
      }
      if (!dialog.open) {
        dialog.showModal();
      }
    });
  }
}
