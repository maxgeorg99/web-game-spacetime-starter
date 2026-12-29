import {
  recruitAbility,
  tickRecruitAbilities,
  recruitSpeedMultiplier,
} from '../shared/game/recruit-effects';
import { dealDamage } from '../shared/game/statistics';
import { applyMagic, magicSpell } from '../shared/game/magic';
import type { Fighter } from '../shared/game/model';
import { neutralHealthScale, neutralWaveHealth } from '../shared/game/unit-balance';
import { campaignWaves } from '../shared/config/campaigns';
import { biomeDef, campaignBiome } from '../shared/config/biomes';
import { wavesFor } from '../src/i18n/content';
import { recentDeathLimit } from '../shared/config/lifecycle';
import { draftOffers } from '../shared/game/drafting';
import { discoveries } from '../shared/config/drafting';
import { placementEffect } from '../shared/game/rules';
import { existsSync, readFileSync } from 'node:fs';
import sharp from 'sharp';
import { deathArt, deathImpacts, deathOffsets, deathSheets } from '../shared/config/death-art';
import { unitSheets } from '../shared/config/unit-art';
import { unitSpritePresentation } from '../shared/config/unit-sprites';
import { launch, advanceProjectiles } from '../shared/game/projectiles';
import { restoreState } from '../shared/game/save';
import { describe, expect, test } from 'bun:test';
import {
  balance,
  holyBoltArt,
  towers,
  units,
  skillTrees,
  uiIcons,
  waves,
  validateCatalog,
  unitDef,
  road,
} from '../shared/config';
import {
  command,
  effectiveStats,
  expansionCells,
  fresh,
  income,
  position,
} from '../shared/game/rules';
import { step } from '../shared/game/combat';
import type { State } from '../shared/game/model';

function settle(s: State) {
  for (let i = 0; i < 4000 && s.phase === 'combat'; i++) {
    step(s);
  }
  expect(s.phase).not.toBe('combat');
}
describe('content integrity', () => {
  test('catalog validates and round-trips as plain data', () => {
    expect(() => validateCatalog()).not.toThrow();
    expect(JSON.parse(JSON.stringify(towers))).toEqual(towers);
  });
  test('every road segment is an adjacent grid cell', () => {
    for (let i = 1; i < road.length; i++) {
      expect(Math.abs(road[i].x - road[i - 1].x) + Math.abs(road[i].y - road[i - 1].y)).toBe(1);
    }
  });
});
describe('commands are atomic and constrained', () => {
  test('road, occupied, missing and unaffordable builds reject without mutation', () => {
    let s = fresh();
    const saved = JSON.stringify(s);
    expect(() => command(s, { type: 'build', kind: 'watchtower', ...road[0] })).toThrow();
    expect(JSON.stringify(s)).toBe(saved);
    expect(() => command(s, { type: 'build', kind: 'watchtower', x: 40, y: 40 })).toThrow();
    s = command(s, { type: 'build', kind: 'watchtower', x: 0, y: -1 });
    expect(() => command(s, { type: 'build', kind: 'watchtower', x: 0, y: -1 })).toThrow();
    s.gold = 0;
    expect(() => command(s, { type: 'build', kind: 'catapult', x: 2, y: 0 })).toThrow();
  });
  test('saved construction reserves land and prevents shots until the tower is ready', () => {
    const ordered = command(fresh(), { type: 'build', kind: 'watchtower', x: 0, y: -1 });
    step(ordered);
    const s = restoreState(JSON.stringify(ordered));
    expect(s.towers[0].constructionTicks).toBe(balance.constructionTicks - 1);
    s.phase = 'combat';
    s.enemies.push({
      id: 99,
      kind: 'raider',
      progress: 2,
      health: 100,
      maxHealth: 100,
      cooldown: 0,
    });
    for (let i = 0; i < balance.constructionTicks - 2; i++) {
      s.enemies[0].progress = 2;
      step(s);
      expect(s.projectiles).toHaveLength(0);
    }
    s.enemies[0].progress = 2;
    step(s);
    expect(s.towers[0].constructionTicks).toBeUndefined();
    expect(s.projectiles).toHaveLength(1);
  });
  test('skill prerequisites, cap, cost and additive stats apply per tower', () => {
    let s = command(fresh(), { type: 'build', kind: 'watchtower', x: 0, y: -1 });
    s.gold = 1000;
    const id = s.towers[0].id;
    expect(() => command(s, { type: 'upgrade', tower: id, node: 'volley' })).toThrow('Requires');
    for (let i = 0; i < 3; i++) {
      s = command(s, { type: 'upgrade', tower: id, node: 'quick-string' });
    }
    expect(s.gold).toBe(940);
    expect(() => command(s, { type: 'upgrade', tower: id, node: 'quick-string' })).toThrow(
      'Max rank',
    );
    s = command(s, { type: 'upgrade', tower: id, node: 'volley' });
    expect(effectiveStats(s.towers[0]).cooldown).toBeCloseTo(0.7 / 1.7);
    s = command(s, { type: 'build', kind: 'watchtower', x: 2, y: 0 });
    expect(effectiveStats(s.towers[1]).cooldown).toBe(0.7);
    s = command(s, { type: 'sell', tower: id });
    expect(s.gold).toBe(895 - 50 + Math.floor(155 * 0.65));
  });
  test('recruit costs meat, cannot recruit enemies or exceed cap', () => {
    let s = fresh();
    s = command(s, { type: 'recruit', kind: 'squire' });
    expect(s.meat).toBe(11);
    expect(s.recruits[0].progress).toBe(road.length - 1);
    expect(() => command(s, { type: 'recruit', kind: 'goblin' })).toThrow();
    s.meat = 0;
    expect(() => command(s, { type: 'recruit', kind: 'squire' })).toThrow();
    s.meat = 1000;
    while (s.recruits.length < balance.maxRecruits) {
      s = command(s, { type: 'recruit', kind: 'squire' });
    }
    expect(() => command(s, { type: 'recruit', kind: 'squire' })).toThrow('full');
  });
  test('draft requires offered kind, adjacent empty cell and correct phase', () => {
    let s = fresh();
    expect(() => command(s, { type: 'expand', kind: 'forest', x: 3, y: 0 })).toThrow();
    s.phase = 'draft';
    s.offers = ['forest'];
    expect(() => command(s, { type: 'expand', kind: 'farm', x: 3, y: 0 })).toThrow();
    expect(() => command(s, { type: 'expand', kind: 'forest', x: 4, y: 4 })).toThrow();
    expect(() => command(s, { type: 'expand', kind: 'forest', x: 0, y: 0 })).toThrow();
    s = command(s, { type: 'expand', kind: 'forest', x: 3, y: 0 });
    expect(s.phase).toBe('prepare');
    expect(income(s).gold).toBe(balance.waveGold + 12);
    expect(() => command(s, { type: 'build', kind: 'watchtower', x: 3, y: 0 })).toThrow();
  });
  test('tower orders work during combat while restart still requires an ended run', () => {
    let s = command(fresh(), { type: 'start' });
    expect(() => command(s, { type: 'restart' })).toThrow();
    s = command(s, { type: 'build', kind: 'watchtower', x: 0, y: -1 });
    const tower = s.towers[0].id;
    s = command(s, { type: 'upgrade', tower, node: 'barbed' });
    expect(s.towers[0].ranks.barbed).toBe(1);
    s = command(s, { type: 'sell', tower });
    expect(s.towers).toHaveLength(0);
    expect(s.phase).toBe('combat');
    s.phase = 'lost';
    expect(() => command(s, { type: 'build', kind: 'watchtower', x: 0, y: -1 })).toThrow(
      'run has ended',
    );
  });
});
describe('shared combat', () => {
  test('wave preview matches spawn queue exactly', () => {
    const s = command(fresh(), { type: 'start' });
    expect(s.queue.length).toBe(waves[0].groups.reduce((n, g) => n + g.count, 0));
    step(s);
    expect(s.enemies[0].kind).toBe(waves[0].groups[0].unit);
  });
  test('recruits march backwards, fight, take damage and retire', () => {
    let s = command(fresh(), { type: 'recruit', kind: 'squire' });
    s = command(s, { type: 'start' });
    s.spawnIn = 100;
    s.queue = ['goblin'];
    step(s);
    expect(s.recruits[0].progress).toBeLessThan(road.length - 1);
    s.recruits[0].progress = 5;
    s.enemies = [
      { id: 999, kind: 'raider', progress: 5.2, health: 115, maxHealth: 115, cooldown: 0 },
    ];
    step(s);
    expect(s.enemies[0].health).toBeLessThan(115);
    expect(s.recruits[0].health).toBeLessThan(110);
    expect(s.recruits[0].progress).toBe(5);
    s.enemies = [];
    s.recruits[0].progress = 0.01;
    step(s);
    expect(s.recruits).toHaveLength(0);
    expect(s.retired).toBe(1);
  });
  test('kills reward once and splash hits neighboring enemies', () => {
    let s = fresh();
    s.gold = 1000;
    s = command(s, { type: 'build', kind: 'catapult', x: 0, y: -1 });
    s = command(s, { type: 'start' });
    s.queue = ['goblin'];
    s.spawnIn = 100;
    s.enemies = [0, 0.2].map((p, i) => ({
      id: 100 + i,
      kind: 'goblin' as const,
      progress: 2 + p,
      // The trailing goblin takes a glancing hit, the leader takes the full boulder.
      health: i === 0 ? 8 : 20,
      maxHealth: 45,
      cooldown: 0,
    }));
    const gold = s.gold;
    step(s);
    expect(s.kills).toBe(0); // A launch is not an impact.
    for (let tick = 0; tick < 20 && s.kills < 2; tick++) {
      step(s);
    }
    expect(s.kills).toBe(2);
    expect(s.gold).toBe(gold + 14);
    step(s);
    expect(s.gold).toBe(gold + 14);
  });
  test('defeat beats victory and freezes simulation', () => {
    const s = command(fresh(), { type: 'build', kind: 'watchtower', x: 0, y: -1 });
    s.phase = 'combat';
    s.lives = 1;
    s.enemies = [{ id: 1, kind: 'brute', progress: 12, health: 300, maxHealth: 300, cooldown: 0 }];
    step(s);
    expect(String(s.phase)).toBe('lost');
    expect(s.towers).toHaveLength(0);
    expect(s.statistics!.towers.watchtower?.built).toBe(1);
    expect(s.statistics!.saleGold).toBe(0);
    const copy = JSON.stringify(s);
    step(s);
    expect(JSON.stringify(s)).toBe(copy);
    expect(command(s, { type: 'restart' })).toEqual(fresh());
  });
  test('a basic defense clears wave one, earns income once, and offers expansion', () => {
    let s = command(fresh(), { type: 'build', kind: 'watchtower', x: 0, y: -1 });
    s = command(s, { type: 'build', kind: 'watchtower', x: 0, y: 1 });
    s = command(s, { type: 'start' });
    settle(s);
    expect(s.phase).toBe('draft');
    expect(s.wave).toBe(1);
    expect(s.meat).toBe(balance.startMeat + balance.waveMeat);
    const saved = JSON.stringify(s);
    step(s);
    expect(JSON.stringify(s)).toBe(saved);
    expect(expansionCells(s).length).toBeGreaterThan(0);
  });
  test('JSON reconstruction produces identical results', () => {
    const s = command(fresh(), { type: 'start' }),
      copy = JSON.parse(JSON.stringify(s));
    for (let i = 0; i < 120; i++) {
      step(s);
      step(copy);
    }
    expect(copy).toEqual(s);
    expect(position(12)).toEqual(road[12]);
  });
  test('a full run is winnable using only starting resources and earned income', () => {
    let s = fresh();
    const spots = [
      { x: 0, y: -1 },
      { x: 0, y: 1 },
      { x: 2, y: 0 },
      { x: -2, y: 1 },
      { x: 2, y: -1 },
      { x: -2, y: 0 },
    ];
    for (let wave = 0; wave < waves.length; wave++) {
      for (const spot of spots) {
        if (s.gold >= 50 && !s.towers.some((tower) => tower.x === spot.x && tower.y === spot.y)) {
          s = command(s, { type: 'build', kind: 'watchtower', ...spot });
        }
      }
      for (const tower of s.towers) {
        while (s.gold >= 25 && (s.towers.find((t) => t.id === tower.id)!.ranks.barbed ?? 0) < 3) {
          s = command(s, { type: 'upgrade', tower: tower.id, node: 'barbed' });
        }
      }
      while (s.meat >= 5 && s.recruits.length < balance.maxRecruits) {
        s = command(s, { type: 'recruit', kind: 'squire' });
      }
      s = command(s, { type: 'start' });
      settle(s);
      if (s.phase === 'draft') {
        s = command(s, {
          type: 'expand',
          kind: s.offers.includes('forest') ? 'forest' : s.offers[0],
          ...expansionCells(s)[0],
        });
      }
    }
    expect(s.phase).toBe('won');
    expect(s.wave).toBe(waves.length);
  });
});

describe('projectiles and presentation data', () => {
  test('all configured unit art, skill icons and projectile assets exist', () => {
    const paths = [
      ...units.flatMap((unit) => [unit.avatar, unit.art]),
      ...skillTrees.flatMap((tree) => tree.nodes.map((node) => node.icon)),
      ...Object.values(uiIcons),
      ...towers.map((tower) => tower.projectile.art),
    ];
    for (const path of paths) {
      expect(existsSync(new URL(`../public/art/${path}.png`, import.meta.url))).toBe(true);
    }
  });
  test('Holy Tower unlocks capstones within its budget and consecrates the impact area', () => {
    let state = fresh();
    state.gold = 2000;
    state = command(state, { type: 'build', kind: 'holy', x: 0, y: -1 });
    const tower = state.towers[0].id;
    const upgrade = (node: string) => command(state, { type: 'upgrade', tower, node });

    expect(() => upgrade('consecration')).toThrow('Requires');
    const twoBranches = [
      ['reach', 'consecration', 'hallowed-ground'],
      ['radiance', 'sunfire', 'judgment'],
    ];
    for (const [first, second, capstone] of twoBranches) {
      for (let rank = 0; rank < 3; rank++) {
        state = upgrade(first);
      }
      expect(() => upgrade(capstone)).toThrow('Requires');
      state = upgrade(second);
      state = upgrade(second);
      state = upgrade(capstone);
    }
    expect(() => upgrade('zeal')).toThrow('12-point limit');
    const stats = effectiveStats(state.towers[0], state);
    expect(stats.damage).toBeCloseTo(65);
    expect(stats.splash).toBeCloseTo(1.05);
    for (let i = 0; i < balance.constructionTicks; i++) {
      step(state);
    }

    state.phase = 'combat';
    const target: Fighter = {
      id: state.nextId++,
      kind: 'mage',
      progress: 2,
      health: 200,
      maxHealth: 200,
      cooldown: 0,
    };
    const nearby: Fighter = { ...target, id: state.nextId++, progress: 2.5 };
    state.enemies.push(target, nearby);
    step(state);
    expect(state.projectiles[0]).toMatchObject({
      art: holyBoltArt,
      attackType: 'divine',
      splash: stats.splash,
    });
    advanceProjectiles(state, 1);
    expect(target.health).toBeCloseTo(200 - stats.damage * 1.3);
    expect(nearby.health).toBeCloseTo(target.health);
    expect(state.impacts[0]).toMatchObject({ holy: true, ally: true, splash: stats.splash });
    expect(state.projectiles).toHaveLength(0);
  });
  test('flight delays damage, follows a moving target, and impacts exactly once', () => {
    const state = fresh();
    const target = {
      id: 99,
      kind: 'raider' as const,
      progress: 2,
      health: 115,
      maxHealth: 115,
      cooldown: 0,
    };
    state.enemies.push(target);
    launch(state, { x: 0, y: 0 }, target, { art: 'arrow', speed: 2 }, 20, 0, true, 48);
    advanceProjectiles(state, 0.1);
    expect(target.health).toBe(115);
    expect(state.projectiles.length).toBe(1);
    target.progress = 3;
    for (let i = 0; i < 30; i++) {
      advanceProjectiles(state, 0.1);
    }
    expect(target.health).toBe(95);
    expect(state.projectiles).toHaveLength(0);
    expect(state.impacts).toHaveLength(1);
  });
  test('a dead target does not receive repeated damage or strand projectiles', () => {
    const state = fresh();
    const target = {
      id: 99,
      kind: 'goblin' as const,
      progress: 2,
      health: 0,
      maxHealth: 45,
      cooldown: 0,
    };
    state.enemies.push(target);
    launch(state, { x: 0, y: 0 }, target, { art: 'arrow', speed: 7 }, 20, 0, true, 48);
    for (let i = 0; i < 20; i++) {
      advanceProjectiles(state, 0.1);
    }
    expect(target.health).toBe(0);
    expect(state.projectiles).toHaveLength(0);
  });
  test('ranged recruits launch arrows instead of instant damage', () => {
    let state = command(fresh(), { type: 'recruit', kind: 'ranger' });
    state = command(state, { type: 'start' });
    state.spawnIn = 100;
    state.recruits[0].progress = 6;
    state.enemies = [
      { id: 99, kind: 'raider', progress: 5, health: 115, maxHealth: 115, cooldown: 0 },
    ];
    step(state);
    expect(state.enemies[0].health).toBe(115);
    expect(state.projectiles).toHaveLength(1);
  });
  test('version-one saves retain economy and towers during projectile migration', () => {
    const old = { ...fresh(), version: 1, shots: [] };
    const migrated = restoreState(JSON.stringify(old));
    expect(migrated.version).toBe(2);
    expect(migrated.gold).toBe(balance.startGold);
    expect(migrated.projectiles).toEqual([]);
    expect('shots' in migrated).toBe(false);
    expect(() => restoreState('{"version":99}')).toThrow('Unsupported');
  });
});

describe('island discoveries', () => {
  test('offers are distinct, stable after restore, gated and include a discovery', () => {
    const state = fresh();
    state.wave = 1;
    const offers = draftOffers(state);
    expect(offers).toHaveLength(3);
    expect(new Set(offers).size).toBe(3);
    expect(offers.some((id) => discoveries[id].rarity !== 'common')).toBe(true);
    expect(offers.every((id) => discoveries[id].unlock <= 1)).toBe(true);
    expect(draftOffers(restoreState(JSON.stringify(state)))).toEqual(offers);
  });
  test('placement preview includes both sides of grove synergy and matches payment', () => {
    let state = fresh();
    state.tiles.push({ x: -3, y: 0, kind: 'forest' });
    state.phase = 'draft';
    state.offers = ['forest'];
    const before = income(state);
    const effect = placementEffect(state, 'forest', { x: -3, y: 1 });
    expect(effect.gold).toBe(20);
    state = command(state, { type: 'expand', kind: 'forest', x: -3, y: 1 });
    expect(income(state).gold - before.gold).toBe(effect.gold);
    expect(state.offers).toEqual([]);
    expect(() => command(state, { type: 'expand', kind: 'forest', x: -3, y: 2 })).toThrow();
  });
  test('landmarks change combat stats without stacking shrines and healing is capped', () => {
    let state = command(fresh(), { type: 'build', kind: 'watchtower', x: 0, y: -1 });
    const tower = state.towers[0],
      base = effectiveStats(tower);
    state.tiles.find((tile) => tile.x === 0 && tile.y === -1)!.kind = 'watchpost';
    state.tiles.push({ x: 0, y: -3, kind: 'shrine' });
    state.tiles.find((tile) => tile.x === -1 && tile.y === -1)!.kind = 'shrine';
    expect(effectiveStats(tower, state).range).toBeCloseTo(base.range * 1.25);
    expect(effectiveStats(tower, state).damage).toBeCloseTo(base.damage * 1.2);
    state.lives = balance.keepHealth - 1;
    state.phase = 'draft';
    state.offers = ['relic'];
    state = command(state, { type: 'expand', kind: 'relic', x: -3, y: 0 });
    expect(state.lives).toBe(balance.keepHealth);
  });
});

describe('twenty-wave campaign', () => {
  test('introduces every enemy in the roster without turning recruits into neutral enemies', () => {
    expect(waves).toHaveLength(20);
    const encountered = new Set<string>(
      waves.flatMap((wave) => wave.groups.map((group) => group.unit)),
    );
    for (const unit of units) {
      if (unit.recruitable) {
        expect(encountered.has(unit.id)).toBe(false);
      } else {
        expect(encountered.has(unit.id)).toBe(true);
      }
    }
    expect(new Set(waves.map((wave) => wave.id)).size).toBe(20);
  });
});

describe('windmill discovery', () => {
  test('has a capped local attack-speed aura and reports only newly affected towers', () => {
    let state = command(fresh(), { type: 'build', kind: 'watchtower', x: -2, y: -1 });
    const tower = state.towers[0];
    const base = effectiveStats(tower, state);
    expect(placementEffect(state, 'windmill', { x: -3, y: -1 }).hastened).toBe(1);
    expect(placementEffect(state, 'windmill', { x: 3, y: 0 }).hastened).toBe(0);
    state.phase = 'draft';
    state.offers = ['windmill'];
    state = command(state, { type: 'expand', kind: 'windmill', x: -3, y: -1 });
    expect(effectiveStats(tower, state).cooldown).toBeCloseTo(base.cooldown / 1.15);
    expect(placementEffect(state, 'windmill', { x: -3, y: 0 }).hastened).toBe(0);
    state.tiles.push({ x: -3, y: 0, kind: 'windmill' });
    expect(effectiveStats(tower, state).cooldown).toBeCloseTo(base.cooldown / 1.15);
    expect(effectiveStats(tower, state).damage).toBe(base.damage);
  });
});

describe('enemy sprite strips', () => {
  for (const id of [
    'slime',
    'mimic',
    'stone_elemental',
    'torch_goblin',
    'bee',
    'bat',
    'imp',
    'boom_fish',
    'slingshot_gnome',
  ] as const) {
    test(`${id} uses complete movement and death strips`, async () => {
      const movement = `units/${id}` as const;
      const unit = unitDef(id);
      expect(unit.art).toBe(movement);
      expect(unit.avatar).toBe(`avatars/${id}`);
      const death = deathArt[movement];
      expect(death).toBe(`death/${id}`);
      for (const [key, sheet] of [
        [movement, unitSheets[movement]],
        [death, deathSheets[death]],
      ] as const) {
        const png = readFileSync(new URL(`../public/art/${key}.png`, import.meta.url));
        expect(sheet.frames).toBeGreaterThan(1);
        expect(sheet.size).toBe(unitSpritePresentation[id].frameSize);
        // PNG IHDR stores width and height at bytes 16 and 20.
        expect(png.readUInt32BE(16)).toBe(sheet.size * sheet.frames);
        expect(png.readUInt32BE(20)).toBe(sheet.size);
        if (key === movement) {
          // A replacement may have the right grid but different transparent padding.
          const { data, info } = await sharp(png)
            .ensureAlpha()
            .raw()
            .toBuffer({ resolveWithObject: true });
          let top = sheet.size;
          let ground = 0;
          for (let y = 0; y < sheet.size; y++) {
            for (let x = 0; x < info.width; x++) {
              if (data[(y * info.width + x) * 4 + 3]) {
                top = Math.min(top, y);
                if (x < sheet.size) {
                  ground = y + 1;
                }
                break;
              }
            }
          }
          expect(unitSpritePresentation[id].topY).toBe(top / sheet.size);
          expect(unitSpritePresentation[id].groundY).toBe(ground / sheet.size);
        }
      }
      if (id !== 'boom_fish') {
        expect(deathImpacts[death]?.frame).toBeGreaterThanOrEqual(0);
        expect(deathImpacts[death]?.frame).toBeLessThan(deathSheets[death].frames);
      }
      if (deathOffsets[death]) {
        expect(deathOffsets[death]).toHaveLength(deathSheets[death].frames);
      }
    });
  }
});

describe('confirmed death presentation records', () => {
  test('records lethal melee once and preserves the final kill across wave completion', () => {
    const s = command(fresh(), { type: 'start' });
    s.queue = [];
    s.enemies = [{ id: 100, kind: 'goblin', progress: 2, health: 1, maxHealth: 45, cooldown: 0 }];
    s.recruits = [
      { id: 101, kind: 'squire', progress: 2, health: 110, maxHealth: 110, cooldown: 0 },
    ];
    step(s);
    expect(s.enemies).toHaveLength(0);
    expect(s.deaths).toEqual([{ id: 100, ...position(2, s) }]);
    expect(s.kills).toBe(1);
    const restored = restoreState(JSON.stringify(s));
    step(restored, true);
    expect(restored.deaths).toEqual(s.deaths);
    expect(restored.kills).toBe(1);
  });

  test('records killed defenders but excludes keep arrivals and retiring defenders', () => {
    const s = command(fresh(), { type: 'start' });
    s.queue = [];
    s.enemies = [
      {
        id: 100,
        kind: 'goblin',
        progress: road.length - 1,
        health: 45,
        maxHealth: 45,
        cooldown: 0,
      },
    ];
    s.recruits = [
      { id: 101, kind: 'squire', progress: 2, health: 0, maxHealth: 110, cooldown: 0 },
      { id: 102, kind: 'squire', progress: 0, health: 110, maxHealth: 110, cooldown: 0 },
    ];
    step(s);
    expect(s.deaths?.map((event) => event.id)).toEqual([101]);
    expect(s.retired).toBe(1);
    expect(s.enemies).toHaveLength(0);
  });

  test('bounds history and discards it on restart', () => {
    const s = command(fresh(), { type: 'start' });
    s.queue = [];
    s.deaths = Array.from({ length: recentDeathLimit }, (_, id) => ({ id, x: 0, y: 0 }));
    s.enemies = [{ id: 1000, kind: 'goblin', progress: 2, health: 0, maxHealth: 45, cooldown: 0 }];
    step(s);
    expect(s.deaths).toHaveLength(recentDeathLimit);
    expect(s.deaths?.[0].id).toBe(1);
    expect(s.deaths?.at(-1)?.id).toBe(1000);
    s.phase = 'lost';
    expect(command(s, { type: 'restart' }).deaths).toBeUndefined();
  });
});

test('neutral health ramps back to standard scaling after the opening', () => {
  expect(Array.from({ length: 7 }, (_, index) => neutralHealthScale(index))).toEqual([
    0.75, 0.82, 0.9, 1, 1.08, 1.17, 1.25,
  ]);
  expect(neutralHealthScale()).toBe(1.25);
});

test.each(['sky-v1', 'volcano-v1', 'ocean-v1', 'highlands-v1'] as const)(
  '%s previews agree with every authored spawn and preserve saves',
  (campaignId) => {
    expect(campaignWaves()).toEqual(waves);
    expect(campaignBiome(undefined)).toBe('sky');
    expect(biomeDef().campaign).toBe('sky-v1');
    expect(restoreState(JSON.stringify(fresh())).campaign).toBeUndefined();
    expect(() => restoreState(JSON.stringify({ ...fresh(), campaign: 'missing' }))).toThrow(
      'Unsupported',
    );
    const campaign = campaignWaves(campaignId);
    expect(campaign).toHaveLength(20);
    expect(new Set(campaign.map((w) => w.id)).size).toBe(20);
    const preview = wavesFor(campaignId);
    for (let index = 0; index < campaign.length; index++) {
      const wave = campaign[index];
      expect(preview[index].groups).toEqual(wave.groups);
      const state = command({ ...fresh(false, campaignId), wave: index }, { type: 'start' });
      expect(state.queue).toEqual(
        wave.groups.flatMap((g) => Array.from({ length: g.count }, () => unitDef(g.unit).id)),
      );
      step(state);
      const first = state.enemies[0];
      expect(first.kind).toBe(unitDef(wave.groups[0].unit).id);
      expect(first.maxHealth).toBe(neutralWaveHealth(first.kind, wave.healthMultiplier, index));
      expect(state.spawnIn).toBeCloseTo(wave.interval - balance.tickSeconds);
    }
    const restarted = command({ ...fresh(false, campaignId), phase: 'lost' }, { type: 'restart' });
    expect(restarted.campaign).toBe(campaignId);
    expect(restarted.wave).toBe(0);
  },
);

test('account profiles only accept the game audience and supported secure avatar URLs', async () => {
  const { accountAuth, profilePicture, verifiedAccountProfile } =
    await import('../shared/config/auth');
  expect(verifiedAccountProfile('guest-host', [], {})).toBeUndefined();
  expect(() => verifiedAccountProfile(accountAuth.issuer, ['another-game'], {})).toThrow(
    'audience',
  );
  expect(
    verifiedAccountProfile(accountAuth.issuer, [accountAuth.clientId], {
      name: 'Captain <Sky>',
      picture: 'https://lh3.googleusercontent.com/avatar',
    }),
  ).toEqual({ displayName: 'Captain Sky', picture: 'https://lh3.googleusercontent.com/avatar' });
  expect(profilePicture('https://cdn.discordapp.com/avatars/123/test.png')).toContain(
    'cdn.discordapp.com',
  );
  for (const value of [
    'javascript:alert(1)',
    'http://cdn.discordapp.com/a',
    'https://cdn.discordapp.com.evil.test/a',
    'https://user:pass@cdn.discordapp.com/a',
    null,
  ]) {
    expect(profilePicture(value)).toBe('');
  }
});

// Recruit effects are authoritative, saved state; no renderer is involved.
describe('landed recruit abilities', () => {
  function raider(kind: Fighter['kind'], id: number, captainSlot = 0): Fighter {
    return {
      id,
      kind,
      captainSlot,
      progress: 1,
      health: 100,
      maxHealth: 100,
      cooldown: 0,
      ability: recruitAbility(kind, 100),
    };
  }
  test('shield absorbs damage before HP, guard does not stack, old fighters stay unchanged', () => {
    const s = fresh();
    const warrior = raider('warrior', 1);
    s.enemies = [warrior, raider('king', 2), raider('king', 3)];
    dealDamage(s, warrior, 40, true);
    expect(warrior.health).toBeCloseTo(91);
    expect(warrior.ability!.shield).toBe(0);
    expect(s.statistics!.damage).toBeCloseTo(9);
    const legacy = { ...warrior, health: 100, ability: undefined };
    dealDamage(s, legacy, 40, true);
    expect(legacy.health).toBe(60);
    const king = s.enemies[1];
    dealDamage(s, king, 40, true);
    expect(king.health).toBe(60);
  });
  test('Monks heal 7%, cannot stack on a target, exclude self, dead and other senders', () => {
    const s = fresh();
    const monk = raider('monk', 1),
      monk2 = raider('monk', 2);
    monk.ability!.cooldown = monk2.ability!.cooldown = 0;
    const patient = raider('warrior', 3),
      foreign = raider('warrior', 4, 1),
      dead = raider('warrior', 5);
    patient.health = foreign.health = 50;
    dead.health = 0;
    s.enemies = [monk, monk2, patient, foreign, dead];
    tickRecruitAbilities(s, 0.1);
    expect(patient.health).toBe(57);
    expect(foreign.health).toBe(50);
    expect(dead.health).toBe(0);
    const restored = JSON.parse(JSON.stringify(s)) as State;
    tickRecruitAbilities(restored, 0.1);
    expect(restored.enemies[2].health).toBe(57);
    const alone = fresh();
    monk.health = 50;
    monk.ability!.cooldown = 0;
    alone.enemies = [monk];
    tickRecruitAbilities(alone, 0.1);
    expect(monk.health).toBe(50);
  });
  test('covering fire cancels damage, splash and magic, one archer per shot with saved cooldown', () => {
    const s = fresh();
    const archer = raider('archer', 1),
      archer2 = raider('archer', 2);
    s.enemies = [archer, archer2];
    const point = position(1, s);
    launch(
      s,
      point,
      archer,
      { art: 'arrow', speed: 7 },
      1000,
      2,
      true,
      12,
      magicSpell(
        {
          id: 9,
          kind: 'sentinel',
          x: 0,
          y: 0,
          ranks: { 'fire-attune': 1 },
          cooldown: 0,
          spent: 120,
        },
        1000,
      ),
      'pierce',
      { towerId: 9, kind: 'watchtower' },
    );
    advanceProjectiles(s, 0.1);
    expect(s.projectiles).toHaveLength(0);
    expect(archer.health).toBe(100);
    expect(archer.burn).toBeUndefined();
    expect(archer.ability!.cooldown).toBe(5);
    expect(archer2.ability!.cooldown).toBe(0);
    const restored = JSON.parse(JSON.stringify(s)) as State;
    expect(restored.enemies[0].ability!.cooldown).toBe(5);
  });
  test('Lancer resists control; Swordsman only mitigates collateral damage', () => {
    const lancer = raider('lancer', 1);
    const spell = magicSpell(
      {
        id: 9,
        kind: 'sentinel',
        x: 0,
        y: 0,
        ranks: { 'frost-attune': 1, 'frost-capstone': 1 },
        casts: 5,
        cooldown: 0,
        spent: 120,
      },
      20,
    );
    applyMagic(lancer, spell);
    expect(lancer.chill!.strength).toBeCloseTo(spell.slow * 0.5);
    expect(lancer.freeze).toBeCloseTo(0.4);
    const swordsman = raider('swordsman', 2);
    dealDamage(undefined, swordsman, 50, true, undefined, true);
    expect(swordsman.health).toBe(70);
    dealDamage(undefined, swordsman, 50, true);
    expect(swordsman.health).toBe(20);
  });
  test('frenzy responds to healing and charge expires in simulation time', () => {
    const berserker = raider('berserker', 1);
    berserker.health = 49;
    expect(recruitSpeedMultiplier(berserker)).toBe(1.35);
    berserker.health = 50;
    expect(recruitSpeedMultiplier(berserker)).toBe(1);
    const s = fresh();
    s.phase = 'combat';
    s.queue = [];
    const horse = raider('horseman', 2);
    horse.raidSpeed = 0;
    s.enemies = [horse];
    expect(recruitSpeedMultiplier(horse)).toBe(1.4);
    for (let i = 0; i < 30; i++) {
      step(s, false, undefined, false);
    }
    expect(recruitSpeedMultiplier(horse)).toBe(1);
  });
});
