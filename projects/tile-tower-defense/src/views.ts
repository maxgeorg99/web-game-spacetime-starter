import {
  recruitEffects,
  recruitEffectIcons,
  type RecruitEffectUnit,
} from '../shared/config/recruit-effects';
import { neutralWaveHealth, scaledRecruitStats } from '../shared/game/unit-balance';
import { combatBalance } from '../shared/config/combat-balance';
import { biomeDef, campaignBiome } from '../shared/config/biomes';
import type { CampaignId } from '../shared/config/campaigns';
import { damageMatrix, type AttackType, type DefenseType } from '../shared/config/damage';
import { unitHighlights, unitTraitIcons } from '../shared/config/unit-presentation';
import { mageAspect, mageMastered, magePoints, branchPoints } from '../shared/game/magic';
import { schools, magicColors } from '../shared/config/magic';
import { discoveries, rarityColors } from '../shared/config/drafting';
import { assetUrl } from './assets';
import { t, th, escapeHtml } from './i18n';
import {
  bevyUnits,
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
import { effectiveStats, upgradeFailure } from '../shared/game/rules';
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

export function buildCards(
  state: State,
  selected: string | undefined,
  locked: boolean,
  faction: Faction = 'blue',
) {
  return towers
    .map(
      (tower) => `
    <button class="action-card ${selected === tower.id ? 'chosen' : ''}" data-build="${tower.id}"
      ${disabled(locked || state.phase !== 'prepare' || state.gold < tower.cost)} title="${escapeHtml(tower.description)}">
      ${portrait(factionArt(tower.avatar, faction))}
      <span class="card-name">${escapeHtml(tower.name)}</span><span class="unit-traits">${combatTypes(tower)}</span>
      <span class="card-cost">${icon('gold')}${tower.cost}</span>
    </button>
  `,
    )
    .join('');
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

function skillButton(state: State, tower: Tower, node: Localized<SkillNode>, locked: boolean) {
  const failure = upgradeFailure(state, tower, node.id);
  const reason =
    failure?.kind === 'points'
      ? t('mage.pointLimit', { count: failure.limit })
      : failure?.kind === 'branch'
        ? t('mage.branchRequired', { count: failure.points })
        : failure?.kind === 'maxed'
          ? t('upgrade.maxed')
          : failure?.kind === 'gold'
            ? t('upgrade.needGold', { gold: failure.amount })
            : failure?.kind === 'prerequisite'
              ? t('skill.requires', {
                  name: treeDef(tower.kind).nodes.find((parent) => parent.id === failure.skill)!
                    .name,
                  rank: failure.rank,
                })
              : failure?.kind === 'unknown'
                ? t('upgrade.unknown')
                : undefined;
  const rank = tower.ranks[node.id] ?? 0;
  return `
    <button data-node="${node.id}" class="skill ${node.capstone ? 'capstone' : ''} ${rank ? 'invested' : ''}"
      ${disabled(locked || state.phase !== 'prepare' || !!reason)} title="${escapeHtml(reason ?? node.description)}">
      <span class="skill-image"><img src="${assetUrl(`art/${node.icon}.png`)}" alt="" /><span>${rank}/${node.maxRank}</span></span>
      <b>${node.capstone ? '✦ ' : ''}${escapeHtml(node.name)}</b>
      <small>${escapeHtml(node.description)}</small>
      <span class="skill-price">${rank >= node.maxRank ? th('tower.maxed') : `${icon('gold')}${node.goldCost}`}</span>
      ${reason && rank < node.maxRank ? `<em>${escapeHtml(reason)}</em>` : ''}
    </button>
  `;
}

export function towerPanel(state: State, tower: Tower, locked: boolean, faction: Faction = 'blue') {
  const definition = towerDef(tower.kind);
  const stats = effectiveStats(tower, state);
  const tree = treeDef(tower.kind);
  const branches = tree.branches
    .map(
      (branch, index) => `
    <section class="skill-branch" ${tower.kind === 'sentinel' ? `style="--school:#${magicColors[schools[index]].toString(16)}"` : ''}><h4>${escapeHtml(branch)} ${tower.kind === 'sentinel' ? `<small>${branchPoints(tower, schools[index])}/10</small>` : ''}</h4>
      ${tree.nodes
        .filter((node) => node.branch === index)
        .map((node) => skillButton(state, tower, node, locked))
        .join('')}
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
    ${tower.kind === 'sentinel' ? `<div class="mage-summary"><b>${th('mage.points', { count: magePoints(tower), limit: tree.pointLimit! })}</b><span>${th(`mage.aspect.${mageAspect(tower)}`)}${mageMastered(tower) ? ` · ${th('mage.mastered')}` : ''}</span><details class="stat-help"><summary>${th('ui.details')}</summary><p>${th('mage.hybrids')}</p></details></div>` : ''}
    <p id="selected-tower-statistics" data-tower="${tower.id}" class="statistics-note">${th('stats.towerSummary', { damage: Math.round(tower.statistics?.damage ?? 0), kills: tower.statistics?.kills ?? 0, shots: tower.statistics?.shots ?? 0 })}</p>
    <div class="skill-tree">${branches}</div>
    <button class="sell" data-sell="yes" ${disabled(locked || state.phase !== 'prepare')}>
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
      ${tree.pointLimit ? `<p>${th('mage.hybrids')}</p>` : ''}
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
function catalogUnit(unit: Localized<UnitDef>, recruitWave = 1) {
  const stats = unit.recruitable
    ? scaledRecruitStats(unit.id, recruitWave)
    : { health: neutralWaveHealth(unit.id, 1), speed: unit.speed };
  return `
    <article>${avatar(unit)}<h3>${escapeHtml(unit.name)}</h3>
      <p>${escapeHtml(unit.description)}</p>${unit.recruitable ? `<p>${recruitEffectDescription(unit.id)}</p>` : ''}<p>${combatTypes({ defenseType: unit.defenseType })}</p>
      <p>${stat('health', stats.health)} ${stat('speed', stats.speed)} ${stat('leak', unit.leak)}<br />
        <small>${unit.recruitable ? th('world.compareWave', { wave: recruitWave }) : th('catalog.beforeWaveScaling')}</small><br />
        ${unit.recruitable ? `${icon('meat')}${th('catalog.recruitCost', { cost: unit.meatCost })}` : `${icon('gold')}${th('catalog.reward', { reward: unit.reward, damage: unit.leak })}`}
      </p>
    </article>
  `;
}
export function catalogContent(campaign?: CampaignId, recruitWave = 1) {
  const waves = wavesFor(campaign);
  const theme = biomeDef(campaignBiome(campaign));
  return `
    <h3>${th('catalog.towers')}</h3><div class="catalog-grid">${towers.map(catalogTower).join('')}</div>
    <h3>${th('catalog.land')}</h3><div class="catalog-grid catalog-tiles">${tiles
      .map((tile) => {
        const rarity = discoveries[tile.id].rarity;
        return `<article class="catalog-tile" style="--rarity:#${rarityColors[rarity].toString(16)}">
        <span class="rarity-label">${th(`draft.${rarity}`)}</span>
        <span class="tile-preview" style="--tile-color:#${theme.terrain[tile.id].toString(16)}">${'art' in tile ? portrait(tile.art) : ''}</span>
        <h4>${escapeHtml(tile.name)}</h4><p>${escapeHtml(tile.description)}</p>
        <small>${th('catalog.tileUnlock', { depth: discoveries[tile.id].unlock })}</small>
      </article>`;
      })
      .join('')}</div>
    <h3>${th('catalog.recruits')}</h3><div class="catalog-grid">${bevyUnits
      .filter((unit) => unit.recruitable)
      .map((unit) => catalogUnit(unit, recruitWave))
      .join('')}</div>
    <h3>${th('catalog.enemies')}</h3><div class="catalog-grid">${bevyUnits
      .filter((unit) => !unit.recruitable)
      .map((unit) => catalogUnit(unit, recruitWave))
      .join('')}</div>
    <h3>${th('catalog.waves')}</h3>
    <div class="catalog-waves">${waves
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
              <span>${icon('health')}<b>×${Number((wave.healthMultiplier * combatBalance.neutralHealthMultiplier).toFixed(3))}</b> ${th('catalog.waveHealth')}</span>
              <span>${icon('cooldown')}<b>${wave.interval}s</b> ${th('catalog.waveSpacing')}</span>
            </div>
            <div class="catalog-wave-groups">${wave.groups
              .map((group) => {
                const unit = unitDef(group.unit);
                return `<div class="catalog-wave-unit">${avatar(unit)}<div><strong>${group.count} × ${escapeHtml(unit.name)}</strong><div class="catalog-wave-unit-stats">${stat('health', neutralWaveHealth(unit.id, wave.healthMultiplier))}${stat('leak', unit.leak)}${combatTypes({ defenseType: unit.defenseType })}</div></div></div>`;
              })
              .join('')}</div>
          </div>
        </details>`,
      )
      .join('')}</div>
  `;
}
