import {
  recruitEffects,
  recruitEffectIcons,
  type RecruitEffectUnit,
} from '../shared/config/recruit-effects';
import {
  neutralHealthScale,
  neutralWaveHealth,
  waveBounty,
  scaledRecruitStats,
} from '../shared/game/unit-balance';
import { rescueSquads, teamBalance, type RescueSquad } from '../shared/config/teams';
import { worldBalance } from '../shared/config/world';
import { combatBalance } from '../shared/config/combat-balance';
import { biomeDef, campaignBiome } from '../shared/config/biomes';
import type { CampaignId } from '../shared/config/campaigns';
import { damageMatrix, type AttackType, type DefenseType } from '../shared/config/damage';
import { unitHighlights, unitTraitIcons } from '../shared/config/unit-presentation';
import { mageAspect, mageMastered, branchPoints } from '../shared/game/magic';
import { schools, magicColors } from '../shared/config/magic';
import { discoveries, rarityColors } from '../shared/config/drafting';
import { assetUrl } from './assets';
import { t, th, escapeHtml } from './i18n';
import {
  campaignEnemies,
  recruitableUnits,
  towers,
  wavesFor,
  tiles,
  treeDef,
  towerDef,
  unitDef,
  tileDef,
  type Localized,
  type LocalizedSkillTree,
} from './i18n/content';
import { factionArt, type Faction } from '../shared/config/factions';
import { balance, uiIcons } from '../shared/config';
import type { SkillNode, TowerDef, UnitDef } from '../shared/config';
import type { State, Tower } from '../shared/game/model';
import { effectiveStats, skillPoints, upgradeFailure } from '../shared/game/rules';
import { portrait, sheets } from './art';

export function icon(name: keyof typeof uiIcons) {
  return `<img class="stat-icon" src="${assetUrl(`art/${uiIcons[name]}.png`)}" alt="" />`;
}
const statSymbols = {
  health: 'health',
  speed: 'speed',
  leak: 'keep-damage',
  damage: 'damage',
  range: 'range',
  cooldown: 'cooldown',
} as const;

/** Symbols stay compact; localized names remain available to assistive tech and hover. */
export function stat(kind: keyof typeof statSymbols, value: number | string) {
  const label = t(`stat.${kind}`);
  return `<span class="compact-stat" role="img" aria-label="${escapeHtml(`${label}: ${value}`)}" title="${escapeHtml(label)}"><span aria-hidden="true">${icon(statSymbols[kind])} ${escapeHtml(String(value))}</span></span>`;
}

export function combatTypes(unit: { attackType?: AttackType; defenseType?: DefenseType }) {
  const attack = unit.attackType;
  const defense = unit.defenseType;
  const matchup = attack
    ? Object.entries(damageMatrix[attack])
        .map(([kind, value]) => `${t(`defense.${kind as DefenseType}`)} ×${value}`)
        .join(' · ')
    : '';
  const incoming = defense
    ? Object.entries(damageMatrix)
        .map(([kind, values]) => `${t(`attack.${kind as AttackType}`)} ×${values[defense]}`)
        .join(' · ')
    : '';
  return `${attack ? `<span class="unit-trait" title="${escapeHtml(matchup)}">${icon(attack)} ${th(`attack.${attack}`)}</span>` : ''}${defense ? `<span class="unit-trait" title="${escapeHtml(incoming)}">${icon(defense)} ${th(`defense.${defense}`)}</span>` : ''}`;
}

export function unitTraits(unit: UnitDef) {
  const speed =
    unit.speed >= unitHighlights.fastSpeed
      ? 'fast'
      : unit.speed <= unitHighlights.slowSpeed
        ? 'slow'
        : undefined;
  const trait = (kind: 'fast' | 'slow' | 'tough') =>
    `<span class="unit-trait trait-${kind}">${icon(unitTraitIcons[kind])}${th(`trait.${kind}`)}</span>`;
  return `<span class="unit-trait-row">${combatTypes({ defenseType: unit.defenseType })}${speed ? trait(speed) : ''}</span>${unit.health >= unitHighlights.toughHealth ? trait('tough') : ''}`;
}

export function avatar(unit: UnitDef, faction?: Faction) {
  if (unit.avatar in sheets) {
    return portrait(faction ? factionArt(unit.avatar, faction) : unit.avatar);
  }
  return `<img class="avatar" src="${assetUrl(`art/${faction ? factionArt(unit.avatar, faction) : unit.avatar}.png`)}" alt="" />`;
}
const number = (value: number) => Number(value.toFixed(1));
const disabled = (condition: boolean) => (condition ? 'disabled' : '');

export function buildCards(faction: Faction) {
  return towers
    .map(
      (tower) => `
    <button type="button" class="action-card" aria-pressed="false" data-build="${tower.id}">
      ${portrait(factionArt(tower.avatar, faction))}
      <span class="build-card-body">
        <span class="card-name">${escapeHtml(tower.name)}</span><span class="unit-traits">${combatTypes(tower)}</span>
        <span class="card-cost">${icon('gold')}${tower.cost}</span>
      </span>
    </button>
  `,
    )
    .join('');
}

export function setActionCardAvailability(
  card: HTMLButtonElement,
  tooltip: string,
  lockReason: string,
  costReason: string,
) {
  const reason = lockReason || costReason;
  card.setAttribute('aria-disabled', String(!!reason));
  card.toggleAttribute('data-cost-short', !lockReason && !!costReason);
  if (reason) {
    card.setAttribute('aria-description', reason);
  } else {
    card.removeAttribute('aria-description');
  }
  card.title = reason ? `${reason}\n${tooltip}` : tooltip;
}

export function draftCards(state: State, selected: string | undefined, locked: boolean) {
  return state.offers
    .map((id) => {
      const tile = tileDef(id);
      const rarity = discoveries[id].rarity;
      return `
      <button style="--rarity:#${rarityColors[rarity].toString(16)}" aria-pressed="${id === selected}" class="action-card draft-card ${id === selected ? 'chosen' : ''}" data-tile="${id}" ${disabled(locked)} title="${escapeHtml(tile.description)}">
        <span class="rarity-label">${th(`draft.${rarity}`)}</span>
        <span class="tile-preview" style="--tile-color:#${biomeDef(campaignBiome(state.campaign)).terrain[id].toString(16)}">${'art' in tile ? portrait(tile.art) : ''}</span>
        <span class="card-name">${escapeHtml(tile.name)}</span>
        <span class="draft-description">${escapeHtml(tile.description)}</span>
        <span class="discovery-label">${th(state.tiles.some((land) => land.kind === id) ? 'draft.owned' : 'draft.new')}</span>
      </button>
    `;
    })
    .join('');
}

function skillButton(
  state: State,
  tower: Tower,
  tree: LocalizedSkillTree,
  node: Localized<SkillNode>,
  locked: boolean,
) {
  const failure = upgradeFailure(state, tower, node.id);
  const messages = {
    points: tree.pointLimit && t('mage.pointLimit', { count: tree.pointLimit }),
    branch: node.branchPoints && t('mage.branchRequired', { count: node.branchPoints }),
    prerequisite:
      node.requires &&
      t('skill.requires', {
        name: tree.nodes.find((parent) => parent.id === node.requires!.id)!.name,
        rank: node.requires.rank,
      }),
    gold: t('upgrade.needGold', { gold: node.goldCost }),
  };
  const rank = tower.ranks[node.id] ?? 0;
  const maxed = rank >= node.maxRank;
  const reason =
    failure?.kind === 'maxed'
      ? t('upgrade.maxed')
      : failure?.kind === 'unknown'
        ? t('upgrade.unknown')
        : failure && messages[failure.kind];
  // Hidden messages still size the row, so a change in eligibility never reflows it.
  const status = Object.entries(messages)
    .filter(([, message]) => typeof message === 'string')
    .map(
      ([kind, message]) =>
        `<em${!maxed && failure?.kind === kind ? '' : ' aria-hidden="true"'}>${escapeHtml(String(message))}</em>`,
    )
    .join('');
  return `
    <button data-node="${node.id}" class="skill ${node.capstone ? 'capstone' : ''} ${rank ? 'invested' : ''}"
      ${disabled(locked || !!failure)} title="${escapeHtml(reason || node.description)}">
      <span class="skill-image"><img src="${assetUrl(`art/${node.icon}.png`)}" alt="" /><span>${rank}/${node.maxRank}</span></span>
      <b>${node.capstone ? '✦ ' : ''}${escapeHtml(node.name)}</b>
      <small>${escapeHtml(node.description)}</small>
      <span class="skill-status">${status}</span>
      <span class="skill-price">
        <span${maxed ? ' aria-hidden="true"' : ''}>${icon('gold')}${node.goldCost}</span>
        <span${maxed ? '' : ' aria-hidden="true"'}>${th('tower.maxed')}</span>
      </span>
    </button>
  `;
}

export function towerPanel(state: State, tower: Tower, locked: boolean, faction: Faction = 'blue') {
  const definition = towerDef(tower.kind);
  const stats = effectiveStats(tower, state);
  const tree = treeDef(tower.kind);
  const branchNodes = tree.branches.map((_, index) =>
    tree.nodes.filter((node) => node.branch === index),
  );
  const skillRows = Math.max(...branchNodes.map((nodes) => nodes.length));
  const skillBudget = tree.pointLimit
    ? th('mage.points', { count: skillPoints(tower), limit: tree.pointLimit })
    : '';
  const mageDetails =
    tower.kind === 'sentinel'
      ? `<span>${th(`mage.aspect.${mageAspect(tower)}`)}${mageMastered(tower) ? ` · ${th('mage.mastered')}` : ''}</span>
         <details class="stat-help"><summary>${th('ui.details')}</summary><p>${th('mage.hybrids')}</p></details>`
      : '';

  const branches = branchNodes
    .map(
      (nodes, index) => `
    <section class="skill-branch" ${tower.kind === 'sentinel' ? `style="--school:#${magicColors[schools[index]].toString(16)}"` : ''}>
      <h4><span>${escapeHtml(tree.branches[index])}</span>${tower.kind === 'sentinel' ? `<small>${branchPoints(tower, schools[index])}/10</small>` : ''}</h4>
      ${nodes.map((node) => skillButton(state, tower, tree, node, locked)).join('')}
    </section>
  `,
    )
    .join('');
  return `
    <div class="tower-heading">${portrait(factionArt(tower.kind === 'sentinel' ? `mage-${mageAspect(tower)}` : definition.avatar, faction))}<div><h2>${escapeHtml(definition.name)}</h2></div></div>
    <div class="tower-stats">
      ${stat('damage', number(stats.damage))}
      ${stat('range', number(stats.range))}
      ${stat('cooldown', `${number(stats.cooldown)}s`)}
    </div>
    ${skillBudget ? `<div class="mage-summary"><b>${skillBudget}</b>${mageDetails}</div>` : ''}
    <p id="selected-tower-statistics" data-tower="${tower.id}" data-lane="${state.district?.slot ?? ''}" class="statistics-note">${th('stats.towerSummary', { damage: Math.round(tower.statistics?.damage ?? 0), kills: tower.statistics?.kills ?? 0, shots: tower.statistics?.shots ?? 0 })}</p>
    <div class="skill-tree" style="--skill-rows:${skillRows}">${branches}</div>
    <button class="sell" data-sell="yes" ${disabled(locked)}>
      ${th('tower.sell')} ${icon('gold')}${Math.floor(tower.spent * balance.sellFraction)}
    </button>
  `;
}

function catalogSkill(tree: LocalizedSkillTree, node: Localized<SkillNode>) {
  const prerequisite = node.requires
    ? tree.nodes.find((parent) => parent.id === node.requires!.id)?.name
    : undefined;
  return `
    <div class="catalog-skill"><img src="${assetUrl(`art/${node.icon}.png`)}" alt="" /><div>
      <b>${node.capstone ? '✦ ' : ''}${escapeHtml(node.name)}</b><small>${escapeHtml(node.description)}</small>
      <small>${th('count.ranks', { count: node.maxRank, gold: node.goldCost })}</small>
      ${prerequisite ? `<small>${th('skill.requires', { name: prerequisite, rank: node.requires!.rank })}</small>` : ''}
    </div></div>
  `;
}
function catalogTower(tower: Localized<TowerDef>) {
  const tree = treeDef(tower.id);
  return `
    <article class="catalog-tower">${portrait(tower.avatar)}<h3>${escapeHtml(tower.name)}</h3>
      <p>${escapeHtml(tower.description)}</p><p>${combatTypes(tower)}</p>
      ${tower.id === 'sentinel' ? `<p>${th('mage.hybrids')}</p>` : ''}
      <p>${th('catalog.towerStats', { gold: tower.cost, damage: tower.damage, range: tower.range, seconds: tower.cooldown })}</p>
      ${tree.branches
        .map((branch, index) => {
          const nodes = tree.nodes.filter((node) => node.branch === index);
          const skills = nodes.map((node) => catalogSkill(tree, node)).join('');
          if (tower.id !== 'sentinel') {
            return `<h4>${escapeHtml(branch)}</h4>${skills}`;
          }
          return `<details class="catalog-branch"><summary class="disclosure-summary">${nodes[0] ? `<img src="${assetUrl(`art/${nodes[0].icon}.png`)}" alt="" />` : ''}<span>${escapeHtml(branch)}</span></summary><div class="catalog-branch-skills">${skills}</div></details>`;
        })
        .join('')}
    </article>
  `;
}
export function recruitEffectDescription(kind: string) {
  const unit = kind as RecruitEffectUnit;
  const effect = recruitEffects[unit];
  if (!effect) {
    return '';
  }
  const values = Object.fromEntries(
    Object.entries(effect).map(([key, value]) => [
      key,
      typeof value === 'number' &&
      ['fraction', 'reduction', 'speedBonus', 'threshold', 'controlMultiplier'].includes(key)
        ? Math.round(value * 100)
        : value,
    ]),
  );
  return `${icon(recruitEffectIcons[unit])} ${th(`recruitEffect.${unit}`, values)}`;
}
function frontierNote() {
  const { entranceWard, bounty } = combatBalance;
  return `<p class="comparison-note">${th('catalog.frontier', {
    percent: Math.round(100 * entranceWard.reduction),
    tiles: entranceWard.tiles,
    wave: bounty.fullWaves + 1,
  })}</p>`;
}
function catalogUnit(unit: Localized<UnitDef>, recruitWave = 1, expanding = false) {
  const reward = expanding
    ? `${unit.reward} → ${waveBounty(unit.reward, combatBalance.bounty.fullWaves)}`
    : unit.reward;
  const stats = unit.recruitable
    ? scaledRecruitStats(unit.id, recruitWave)
    : { health: neutralWaveHealth(unit.id, 1), speed: unit.speed };
  return `
    <article>${avatar(unit)}<h3>${escapeHtml(unit.name)}</h3>
      <p>${escapeHtml(unit.description)}</p>${unit.recruitable ? `<p>${recruitEffectDescription(unit.id)}</p>` : ''}<p>${combatTypes({ defenseType: unit.defenseType })}</p>
      <p>${stat('health', stats.health)} ${stat('speed', stats.speed)} ${stat('leak', unit.leak)}<br />
        <small>${unit.recruitable ? th('world.compareWave', { wave: recruitWave }) : th('catalog.beforeWaveScaling')}</small><br />
        ${unit.recruitable ? `${icon('meat')}${th('catalog.recruitCost', { cost: unit.meatCost })}` : `${icon('gold')}${th('catalog.reward', { reward, damage: unit.leak })}`}
      </p>
    </article>
  `;
}
export const catalogSections = [
  'towers',
  'enemies',
  'damageTypes',
  'recruits',
  'land',
  'waves',
  'teams',
] as const;
type CatalogSection = (typeof catalogSections)[number];

export function catalogMenu() {
  const art = {
    towers: portrait(towerDef('watchtower').avatar),
    enemies: avatar(unitDef('ogre')),
    damageTypes: icon('blunt'),
    recruits: avatar(unitDef('warrior')),
    land: portrait('tiles/grove'),
    waves: icon('defense'),
    teams: avatar(unitDef('archer')),
  };
  return catalogSections
    .map(
      (section) => `<button id="catalog-${section}" type="button" class="catalog-section">
        <span class="catalog-section-art" aria-hidden="true">${art[section]}</span>
        <span>${th(`catalog.${section}`)}</span><span aria-hidden="true">›</span>
      </button>`,
    )
    .join('');
}

export function catalogContent(
  section: CatalogSection,
  campaign?: CampaignId,
  recruitWave = 1,
  expanding = false,
  team?: { faction: Faction; squads: readonly RescueSquad[] },
) {
  switch (section) {
    case 'teams': {
      const { faction, squads = rescueSquads } = team ?? {};
      const blocks = [
        [icon('health'), th('team.mode'), th('team.guide.roads')],
        [portrait(towerDef('watchtower').avatar), th('common.build'), th('team.guide.build')],
        [
          avatar(unitDef('archer'), faction),
          th('common.recruit'),
          th('team.guide.raids', {
            start: teamBalance.openingRaidSlots[0],
            max: worldBalance.maxIncomingUnits,
            wave: teamBalance.openingRaidSlots.length + 1,
          }),
        ],
        [
          avatar(unitDef(squads[0].unit), faction),
          th('team.rescue'),
          th('team.rescueHint', { seconds: teamBalance.rescue.seconds }) +
            squads
              .map(
                ({ unit, count, cost }) =>
                  `<span class="guide-squad">${avatar(unitDef(unit), faction)} ${count} × ${escapeHtml(unitDef(unit).name)} · ${th(`team.help.${unit}`)} ${icon('meat')} ${cost}</span>`,
              )
              .join(''),
        ],
        [
          icon('defense'),
          th('tutorial.title.displaced'),
          th('team.guide.result', { waves: worldBalance.matchWaves }),
        ],
      ];
      return `<div class="team-guide">${blocks.map(([art, title, body]) => `<article><h3>${art}${title}</h3><p>${body}</p></article>`).join('')}</div>`;
    }
    case 'towers':
      return `<div class="catalog-grid">${towers.map(catalogTower).join('')}</div>`;
    case 'enemies':
      return `${expanding ? frontierNote() : ''}<div class="catalog-grid">${campaignEnemies.map((unit) => catalogUnit(unit, 1, expanding)).join('')}</div>`;
    case 'damageTypes':
      return catalogDamageTypes();
    case 'recruits':
      return `<div class="catalog-grid">${recruitableUnits.map((unit) => catalogUnit(unit, recruitWave)).join('')}</div>`;
    case 'land': {
      const theme = biomeDef(campaignBiome(campaign));
      return `<div class="catalog-grid catalog-tiles">${tiles
        .map((tile) => {
          const rarity = discoveries[tile.id].rarity;
          return `<article class="catalog-tile" style="--rarity:#${rarityColors[rarity].toString(16)}">
            <span class="rarity-label">${th(`draft.${rarity}`)}</span>
            <span class="tile-preview" style="--tile-color:#${theme.terrain[tile.id].toString(16)}">${'art' in tile ? portrait(tile.art) : ''}</span>
            <h4>${escapeHtml(tile.name)}</h4><p>${escapeHtml(tile.description)}</p>
            <small>${th('catalog.tileUnlock', { depth: discoveries[tile.id].unlock })}</small>
          </article>`;
        })
        .join('')}</div>`;
    }
    case 'waves':
      return catalogWaves(campaign, expanding);
  }
}

function catalogDamageTypes() {
  const defenses = Object.keys(damageMatrix.blunt) as DefenseType[];
  return `
    <p class="comparison-note">${th('catalog.damageHelp', {
      attack: t('attack.blunt'),
      defense: t('defense.armor'),
      percent: Math.round(damageMatrix.blunt.armor * 100),
    })}</p>
    <table class="damage-matchups" aria-label="${th('catalog.damageTypes')}">
      <thead>
        <tr>
          <th scope="col">${th('catalog.attackType')}</th>
          ${defenses.map((defense) => `<th scope="col">${icon(defense)}${th(`defense.${defense}`)}</th>`).join('')}
        </tr>
      </thead>
      <tbody>
        ${Object.entries(damageMatrix)
          .map(
            ([attack, multipliers]) => `<tr>
              <th scope="row">${icon(attack as AttackType)}${th(`attack.${attack as AttackType}`)}</th>
              ${defenses.map((defense) => `<td>${Math.round(multipliers[defense] * 100)}%</td>`).join('')}
            </tr>`,
          )
          .join('')}
      </tbody>
    </table>`;
}

function catalogWaves(campaign?: CampaignId, expanding = false) {
  const waves = wavesFor(campaign);
  return `
    ${expanding ? frontierNote() : ''}<div class="catalog-waves">${waves
      .map(
        (wave, index) => `
        <details class="catalog-wave">
          <summary class="disclosure-summary">
            <span class="catalog-wave-title"><span class="catalog-wave-number">${index + 1}</span><strong>${escapeHtml(wave.name)}</strong></span>
            <span class="catalog-wave-roster">${wave.groups
              .map((group) => {
                const unit = unitDef(group.unit);
                return `<span class="catalog-wave-token" role="img" aria-label="${escapeHtml(`${group.count} × ${unit.name}`)}" title="${escapeHtml(unit.name)}"><span aria-hidden="true">${avatar(unit)}<b>×${group.count}</b></span></span>`;
              })
              .join('')}</span>
          </summary>
          <div class="catalog-wave-content">
            ${wave.description ? `<p class="catalog-wave-description">${escapeHtml(wave.description)}</p>` : ''}
            <div class="catalog-wave-modifiers">
              <span>${icon('health')}<b>×${Number((wave.healthMultiplier * neutralHealthScale(index)).toFixed(3))}</b> ${th('catalog.waveHealth')}</span>
              <span>${icon('cooldown')}<b>${wave.interval}s</b> ${th('catalog.waveSpacing')}</span>
            </div>
            <div class="catalog-wave-groups">${wave.groups
              .map((group) => {
                const unit = unitDef(group.unit);
                return `<div class="catalog-wave-unit">${avatar(unit)}<div><strong>${group.count} × ${escapeHtml(unit.name)}</strong><div class="catalog-wave-unit-stats">${stat('health', neutralWaveHealth(unit.id, wave.healthMultiplier, index))}${stat('leak', unit.leak)}<span>${icon('gold')} ${expanding ? waveBounty(unit.reward, index) : unit.reward}</span>${combatTypes({ defenseType: unit.defenseType })}</div></div></div>`;
              })
              .join('')}</div>
          </div>
        </details>`,
      )
      .join('')}</div>
  `;
}
