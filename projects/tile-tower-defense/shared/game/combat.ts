import { Battlefield, type Target } from './battlefield';
import { fighterDef } from './teams';
import { tickRecruitAbilities, recruitSpeedMultiplier } from './recruit-effects';
import { neutralWaveHealth, waveBounty } from './unit-balance';
import { campaignWaves } from '../config/campaigns';
import { recentDeathLimit } from '../config/lifecycle';
import { credit, dealDamage, statistics, towerSource } from './statistics';
import { damageMultiplier } from '../config/damage';
import { pathFor } from './paths';
import { magicSpell, tickMagic, migrateMages } from './magic';
import { launch, advanceProjectiles } from './projectiles';
import { balance, towerDef, unitDef } from '../config';
import type { Fighter, State } from './model';
import { distance, effectiveStats, finishWave, position } from './rules';

/** Construction advances during drafting as well as battle. Older towers have no timer. */
export function advanceConstruction(s: State): boolean {
  if (s.phase === 'lost' || s.phase === 'won') {
    return false;
  }
  let changed = false;
  for (const tower of s.towers) {
    if (tower.constructionTicks === undefined) {
      continue;
    }
    tower.constructionTicks--;
    if (tower.constructionTicks <= 0) {
      delete tower.constructionTicks;
    }
    changed = true;
  }
  return changed;
}

/** One fixed simulation step. Both workshop and server call this exact function. */
export function step(
  s: State,
  defendBetweenWaves = false,
  onLeak?: (enemy: Fighter, damage: number) => void,
  automaticCompletion = true,
  tickConstruction = true,
) {
  if (tickConstruction) {
    advanceConstruction(s);
  }
  if (s.phase === 'prepare' || s.phase === 'combat' || (defendBetweenWaves && s.phase !== 'lost')) {
    statistics(s).seconds += balance.tickSeconds;
  }
  if (s.phase !== 'combat' && (!defendBetweenWaves || s.phase === 'lost')) {
    return;
  }
  runCombat(new Battlefield([s]), onLeak, automaticCompletion);
}

/** A single phased step prevents a road from moving, leaking or paying bounties
 * before towers on another road have resolved their shots. */
export function stepIsland(states: State[], onLeak?: (enemy: Fighter, damage: number) => void) {
  runCombat(new Battlefield(states), onLeak, false);
}

function runCombat(
  field: Battlefield,
  onLeak: ((enemy: Fighter, damage: number) => void) | undefined,
  automaticCompletion: boolean,
) {
  const dt = balance.tickSeconds;
  for (const s of field.lanes) {
    migrateMages(s);
    s.impacts = [];
    for (const fighter of s.enemies) {
      tickMagic(fighter, dt, s, true, field);
    }
    for (const fighter of s.recruits) {
      tickMagic(fighter, dt, s, false);
    }
    tickRecruitAbilities(s, dt);
  }
  for (const s of field.lanes) {
    advanceProjectiles(s, dt, field);
  }
  for (const s of field.lanes) {
    s.spawnIn -= dt;
    if (s.phase === 'combat' && s.queue.length && s.spawnIn <= 0) {
      const kind = s.queue.shift()!;
      const wave = campaignWaves(s.campaign)[s.wave];
      const health = neutralWaveHealth(kind, wave.healthMultiplier, s.wave);
      s.enemies.push({ id: s.nextId++, kind, progress: 0, health, maxHealth: health, cooldown: 0 });
      s.spawnIn += wave.interval;
    }
  }
  for (const s of field.lanes) {
    fireTowers(s, field, dt);
  }
  for (const s of field.lanes) {
    moveFighters(s, dt, onLeak, automaticCompletion);
    // The field only includes roads that were alive at the start of this tick.
    // A displaced captain can build again on a surviving road after this loss.
    if (s.phase === 'lost' && s.district) {
      const owner = s.district.slot;
      for (const road of field.lanes) {
        road.towers = road.towers.filter((tower) => tower.builder !== owner);
        road.projectiles = road.projectiles.filter(
          (shot) => shot.source?.builder !== owner && shot.targetLane !== owner,
        );
      }
    }
  }
}

function fireTowers(s: State, field: Battlefield, dt: number) {
  for (const tower of s.towers) {
    if (tower.constructionTicks) {
      continue;
    }
    tower.cooldown = Math.max(0, tower.cooldown - dt);
    if (tower.cooldown > 0 || (!s.district && !s.enemies.length)) {
      continue;
    }
    const stats = effectiveStats(tower, s);
    let target: Target | undefined;
    for (const lane of field.lanes) {
      if (!field.intersects(lane, tower, stats.range)) {
        continue;
      }
      for (const candidate of field.targets(lane)) {
        if (candidate.fighter.health <= 0) {
          continue;
        }
        // Compare raw progress on the same road. Subtracting nearly equal
        // progress from a long road can round distinct positions to a tie.
        if (target) {
          if (lane === target.lane) {
            const delta = candidate.fighter.progress - target.fighter.progress;
            if (delta < 0 || (delta === 0 && candidate.fighter.id >= target.fighter.id)) {
              continue;
            }
          } else if (candidate.remaining >= target.remaining) {
            // Different roads use distance to their respective keeps, then stable slot order.
            continue;
          }
        }
        if (distance(tower, candidate.point) <= stats.range) {
          target = candidate;
        }
      }
    }
    if (!target) {
      continue;
    }
    tower.casts = (tower.casts ?? 0) + 1;
    const source = towerSource(tower, s);
    credit(s, source, 'shots', 1, field);
    const spell = tower.kind === 'sentinel' ? magicSpell(tower, stats.damage) : undefined;
    const definition = spell
      ? { ...towerDef(tower.kind).projectile, art: `magic/${spell.school}-bolt` }
      : towerDef(tower.kind).projectile;
    launch(
      s,
      tower,
      target.fighter,
      definition,
      stats.damage,
      stats.splash,
      true,
      48,
      spell,
      towerDef(tower.kind).attackType,
      source,
      target.lane,
    );
    tower.cooldown = stats.cooldown;
  }
}

function moveFighters(
  s: State,
  dt: number,
  onLeak: ((enemy: Fighter, damage: number) => void) | undefined,
  automaticCompletion: boolean,
) {
  const road = pathFor(s);
  // Recruits and enemies acquire spatial targets. Melee contact blocks passage; ranged units may stop earlier.
  function advance(f: Fighter, opponents: Fighter[], direction: 1 | -1) {
    if (f.health <= 0 || (f.freeze ?? 0) > 0) {
      return;
    }
    const def = fighterDef(f);
    const speed = (f.raidSpeed ?? def.speed) * recruitSpeedMultiplier(f);
    f.cooldown = Math.max(0, f.cooldown - dt);
    const movement = direction * speed * dt * (1 - (f.chill?.strength ?? 0));
    // Shared rounds use one-way raids without local defenders.
    if (!opponents.length) {
      f.progress += movement;
      return;
    }
    const p = position(f.progress, s);
    let target: Fighter | undefined;
    let nearest = def.range;
    let blocked = false;
    for (const opponent of opponents) {
      // Only a rescue warrior can hold unarmed enemies. Its lifetime bounds the block.
      if (opponent.health <= 0 || (opponent.rescue && opponent.kind !== 'warrior' && !def.damage)) {
        continue;
      }
      if (Math.abs(opponent.progress - f.progress) < 0.4) {
        blocked = true;
      }
      const separation = distance(p, position(opponent.progress, s));
      if (
        separation < nearest ||
        (separation === nearest && (!target || opponent.id < target.id))
      ) {
        target = opponent;
        nearest = separation;
      }
    }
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
    } else if (!blocked) {
      f.progress += movement;
    }
  }
  for (const recruit of s.recruits) {
    advance(recruit, s.enemies, -1);
    if (recruit.rescue) {
      recruit.rescue.remaining -= dt;
    }
  }
  for (const enemy of s.enemies) {
    advance(enemy, s.recruits, 1);
  }
  for (const enemy of s.enemies) {
    if (enemy.ability) {
      enemy.ability.charge = Math.max(0, enemy.ability.charge - dt);
    }
    if (enemy.health <= 0) {
      const base = enemy.reward ?? unitDef(enemy.kind).reward;
      const reward = s.path && enemy.captainSlot === undefined ? waveBounty(base, s.wave) : base;
      s.gold += reward;
      s.kills++;
      statistics(s).bounty += reward;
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
  s.recruits = s.recruits.filter(
    (r) => r.health > 0 && r.progress > 0 && (!r.rescue || r.rescue.remaining > 0.000001),
  );
  if (s.lives <= 0) {
    s.phase = 'lost';
    s.towers = [];
    if (s.district) {
      s.enemies = [];
      s.recruits = [];
      s.recruitEvents = [];
    }
    s.projectiles = [];
    s.queue = [];
    s.impacts = [];
    return;
  }
  if (automaticCompletion && s.phase === 'combat' && !s.queue.length && !s.enemies.length) {
    finishWave(s);
  }
}
