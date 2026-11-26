import { tickRecruitAbilities, recruitSpeedMultiplier } from './recruit-effects';
import { neutralWaveHealth } from './unit-balance';
import { campaignWaves } from '../config/campaigns';
import { recentDeathLimit } from '../config/lifecycle';
import { credit, dealDamage, statistics, towerSource } from './statistics';
import { damageMultiplier } from '../config/damage';
import { pathFor } from './paths';
import { magicSpell, tickMagic, migrateMages } from './magic';
import { launch, advanceProjectiles } from './projectiles';
import { balance, towerDef, unitDef } from '../config';
import type { Fighter, State } from './model';
import { command, distance, effectiveStats, finishWave, position } from './rules';

/** One fixed simulation step. Both workshop and server call this exact function. */
export function step(
  s: State,
  defendBetweenWaves = false,
  automaticWaves = true,
  onLeak?: (enemy: Fighter, damage: number) => void,
  automaticCompletion = true,
) {
  if (s.phase === 'prepare' || s.phase === 'combat' || (defendBetweenWaves && s.phase !== 'lost')) {
    statistics(s).seconds += balance.tickSeconds;
  }
  if (automaticWaves && s.phase === 'prepare') {
    s.preparationRemaining = Math.max(
      0,
      (s.preparationRemaining ?? balance.wavePreparationSeconds) - balance.tickSeconds,
    );
    if (s.preparationRemaining <= 0.000001) {
      Object.assign(s, command(s, { type: 'start' }));
    }
  }
  if (s.phase !== 'combat' && (!defendBetweenWaves || s.phase === 'lost')) {
    return;
  }
  migrateMages(s);
  const dt = balance.tickSeconds;
  const road = pathFor(s);
  s.impacts = [];
  for (const fighter of [...s.enemies, ...s.recruits]) {
    tickMagic(fighter, dt, s, s.enemies.includes(fighter));
  }
  tickRecruitAbilities(s, dt);
  advanceProjectiles(s, dt);
  s.spawnIn -= dt;
  if (s.phase === 'combat' && s.queue.length && s.spawnIn <= 0) {
    const kind = s.queue.shift()!;
    const wave = campaignWaves(s.campaign)[s.wave];
    const health = neutralWaveHealth(kind, wave.healthMultiplier, s.wave, s.campaign);
    s.enemies.push({ id: s.nextId++, kind, progress: 0, health, maxHealth: health, cooldown: 0 });
    s.spawnIn += wave.interval;
  }
  for (const tower of s.towers) {
    tower.cooldown = Math.max(0, tower.cooldown - dt);
    if (tower.cooldown > 0) {
      continue;
    }
    const stats = effectiveStats(tower, s);
    const target = s.enemies
      .filter((e) => e.health > 0 && distance(tower, position(e.progress, s)) <= stats.range)
      .sort((a, b) => b.progress - a.progress || a.id - b.id)[0];
    if (!target) {
      continue;
    }
    tower.casts = (tower.casts ?? 0) + 1;
    credit(s, towerSource(tower), 'shots', 1);
    const spell = tower.kind === 'sentinel' ? magicSpell(tower, stats.damage) : undefined;
    const definition = spell
      ? { ...towerDef(tower.kind).projectile, art: `magic/${spell.school}-bolt` }
      : towerDef(tower.kind).projectile;
    launch(
      s,
      tower,
      target,
      definition,
      stats.damage,
      stats.splash,
      true,
      48,
      spell,
      towerDef(tower.kind).attackType,
      towerSource(tower),
    );
    tower.cooldown = stats.cooldown;
  }
  // Recruits and enemies acquire spatial targets. Melee contact blocks passage; ranged units may stop earlier.
  function advance(f: Fighter, opponents: Fighter[], direction: 1 | -1) {
    if (f.health <= 0 || (f.freeze ?? 0) > 0) {
      return;
    }
    const def = unitDef(f.kind),
      p = position(f.progress, s);
    const speed = (f.raidSpeed ?? def.speed) * recruitSpeedMultiplier(f);
    f.cooldown = Math.max(0, f.cooldown - dt);
    const living = opponents.filter((o) => o.health > 0);
    const target = living
      .filter((o) => distance(p, position(o.progress, s)) <= def.range)
      .sort(
        (a, b) =>
          distance(p, position(a.progress, s)) - distance(p, position(b.progress, s)) ||
          a.id - b.id,
      )[0];
    if (target) {
      if (f.cooldown <= 0) {
        if (def.projectile) {
          launch(
            s,
            p,
            target,
            def.projectile,
            def.damage,
            0,
            direction === -1,
            12,
            undefined,
            'attackType' in def ? def.attackType : undefined,
          );
        } else {
          dealDamage(
            s,
            target,
            def.damage *
              damageMultiplier(
                'attackType' in def ? def.attackType : undefined,
                'defenseType' in unitDef(target.kind)
                  ? unitDef(target.kind).defenseType
                  : undefined,
              ),
            direction === -1,
          );
          s.impacts.push({ ...position(target.progress, s), splash: 0, ally: direction === -1 });
        }
        f.cooldown = def.cooldown;
      }
    } else {
      const blocked = living.some((o) => Math.abs(o.progress - f.progress) < 0.4);
      if (!blocked) {
        f.progress += direction * speed * dt * (1 - (f.chill?.strength ?? 0));
      }
    }
  }
  for (const recruit of s.recruits) {
    advance(recruit, s.enemies, -1);
  }
  for (const enemy of s.enemies) {
    advance(enemy, s.recruits, 1);
  }
  for (const enemy of s.enemies) {
    if (enemy.ability) {
      enemy.ability.charge = Math.max(0, enemy.ability.charge - dt);
    }
    if (enemy.health <= 0) {
      s.gold += enemy.reward ?? unitDef(enemy.kind).reward;
      s.kills++;
      statistics(s).bounty += enemy.reward ?? unitDef(enemy.kind).reward;
    } else if (enemy.progress >= road.length - 1) {
      const damage = Math.min(s.lives, enemy.leak ?? unitDef(enemy.kind).leak);
      statistics(s).leaks++;
      statistics(s).keepDamage += damage;
      onLeak?.(enemy, damage);
      s.lives = Math.max(0, s.lives - damage);
    }
  }
  const killed = [...s.enemies, ...s.recruits].filter((fighter) => fighter.health <= 0);
  if (killed.length) {
    s.deaths = [
      ...(s.deaths ?? []),
      ...killed.map((fighter) => ({ id: fighter.id, ...position(fighter.progress, s) })),
    ].slice(-recentDeathLimit);
  }
  s.enemies = s.enemies.filter((e) => e.health > 0 && e.progress < road.length - 1);
  s.retired += s.recruits.filter((r) => r.health > 0 && r.progress <= 0).length;
  s.recruits = s.recruits.filter((r) => r.health > 0 && r.progress > 0);
  if (s.lives <= 0) {
    s.phase = 'lost';
    s.projectiles = [];
    s.queue = [];
    s.impacts = [];
    return;
  }
  if (automaticCompletion && s.phase === 'combat' && !s.queue.length && !s.enemies.length) {
    finishWave(s);
  }
}
