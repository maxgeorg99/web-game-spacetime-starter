import type { BiomeId } from '../shared/config/biomes';
import { crews } from '../shared/config/crews';
import type { Side } from '../shared/config/teams';
import type { TeamResult } from '../shared/game/teams';
import { assetUrl } from './assets';
import { t } from './i18n';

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
