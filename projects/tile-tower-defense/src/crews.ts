import type { BiomeId } from '../shared/config/biomes';
import { crews } from '../shared/config/crews';
import type { Side } from '../shared/config/teams';
import { teamOutcome, type TeamResult } from '../shared/game/teams';
import { assetUrl } from './assets';
import { escapeHtml, t, th } from './i18n';

export function crewName(biome: BiomeId = 'sky', side: Side) {
  return t(`crew.${crews[biome][side].id}`);
}

export function crest(biome: BiomeId = 'sky', side: Side) {
  const { art, id } = crews[biome][side];
  return `<img class="crest" data-crew="${id}" src="${assetUrl('art/' + art + '.png')}" width="16" height="16" alt="">`;
}

/** Historical scores use the saved campaign even after switching worlds. */
export function crewResult(biome: BiomeId, team: TeamResult) {
  const other = team.side === 'A' ? 'B' : 'A';
  return t('team.result', {
    size: team.size,
    crew: crewName(biome, team.side),
    own: team[team.side],
    opponent: crewName(biome, other),
    other: team[other],
  });
}

/** Only the wave limit and draws need a comparison. The captain's crew stays on the left. */
export function crewResultMarkup(biome: BiomeId, team: TeamResult, waveLimitReached = false) {
  const other = team.side === 'A' ? 'B' : 'A';
  const outcome = teamOutcome(team);
  const winner = outcome === 'draw' ? undefined : outcome === 'victory' ? team.side : other;
  const headline = winner
    ? `${crest(biome, winner)}${th('team.winner', { crew: crewName(biome, winner) })}`
    : th('team.tie');
  const score = escapeHtml(crewResult(biome, team));
  const health =
    winner && !waveLimitReached
      ? th('team.winnerHP', { hp: team[winner] })
      : `${th('team.remainingHP')}
      <span class="result-score" role="img" aria-label="${score}" title="${score}">${crest(biome, team.side)}${team[team.side]} – ${team[other]}${crest(biome, other)}</span>`;
  return `<strong class="result-winner">${headline}</strong>
    <span class="result-hp">${health}</span>`;
}
