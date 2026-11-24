import { recruitEffect, recruitEffects as effects } from '../config/recruit-effects';
import type { Fighter, Point, Projectile, State } from './model';
import { distance, position } from './geometry';

export function recruitAbility(kind: string, health: number): Fighter['ability'] {
  if (!recruitEffect(kind)) {
    return undefined;
  }
  return {
    version: 1,
    cooldown: kind === 'monk' ? effects.monk.interval : 0,
    healLock: 0,
    shield: kind === 'warrior' ? health * effects.warrior.fraction : 0,
    charge: kind === 'horseman' ? effects.horseman.seconds : 0,
  };
}
export function hasAbility(f: Fighter, kind: string) {
  return f.kind === kind && f.ability?.version === 1 && f.captainSlot !== undefined;
}
function allied(a: Fighter, b: Fighter) {
  return a.captainSlot !== undefined && a.captainSlot === b.captainSlot;
}
export function royalGuard(s: State, target: Fighter) {
  return (
    !!target.ability &&
    target.kind !== 'king' &&
    s.enemies.some(
      (king) =>
        king.health > 0 &&
        hasAbility(king, 'king') &&
        allied(king, target) &&
        distance(position(king.progress, s), position(target.progress, s)) <= effects.king.range,
    )
  );
}
export function recruitSpeedMultiplier(f: Fighter) {
  if (hasAbility(f, 'berserker') && f.health < f.maxHealth * effects.berserker.threshold) {
    return 1 + effects.berserker.speedBonus;
  }
  if (hasAbility(f, 'horseman') && (f.ability?.charge ?? 0) > 0) {
    return 1 + effects.horseman.speedBonus;
  }
  return 1;
}
export function effectEvent(
  s: State,
  kind: 'heal' | 'intercept',
  at: Point,
  from?: Point,
  target?: number,
) {
  s.recruitEvents = [
    ...(s.recruitEvents ?? []),
    { id: s.nextId++, kind, ...at, from, target, remaining: 1.5 },
  ].slice(-32);
}
/** Runs after damage-over-time, before projectile impacts; dead healers never act. */
export function tickRecruitAbilities(s: State, dt: number) {
  s.recruitEvents = (s.recruitEvents ?? [])
    .map((e) => ({ ...e, remaining: e.remaining - dt }))
    .filter((e) => e.remaining > 0);
  const fighters = s.enemies.filter((f) => f.health > 0 && f.ability).sort((a, b) => a.id - b.id);
  for (const f of fighters) {
    const a = f.ability!;
    a.cooldown = Math.max(0, a.cooldown - dt);
    a.cast = Math.max(0, (a.cast ?? 0) - dt);
    a.healLock = Math.max(0, a.healLock - dt);
  }
  for (const f of fighters) {
    const a = f.ability!;
    if (!hasAbility(f, 'monk') || a.cooldown > 0.000001 || (f.freeze ?? 0) > 0) {
      continue;
    }
    const targets = fighters
      .filter(
        (t) =>
          t.id !== f.id &&
          allied(f, t) &&
          t.health < t.maxHealth &&
          t.ability!.healLock <= 0.000001 &&
          distance(position(f.progress, s), position(t.progress, s)) <= effects.monk.range,
      )
      .sort((a, b) => a.health / a.maxHealth - b.health / b.maxHealth || a.id - b.id)
      .slice(0, effects.monk.targets);
    if (!targets.length) {
      continue;
    }
    for (const t of targets) {
      t.health = Math.min(t.maxHealth, t.health + t.maxHealth * effects.monk.fraction);
      t.ability!.healLock = effects.monk.interval;
      effectEvent(s, 'heal', position(t.progress, s), position(f.progress, s), t.id);
    }
    a.cooldown = effects.monk.interval;
    a.cast = 0.8;
  }
}
/** Intercept immediately before impact, making the shot visibly reach its defenders. */
export function interceptProjectile(s: State, p: Projectile, target: Fighter | undefined) {
  if (!p.ally || !p.source || !target?.ability || target.health <= 0 || p.magic?.chained) {
    return false;
  }
  const archer = s.enemies
    .filter(
      (f) =>
        f.health > 0 &&
        hasAbility(f, 'archer') &&
        allied(f, target) &&
        f.ability!.cooldown <= 0.000001 &&
        !(f.freeze && f.freeze > 0) &&
        distance(position(f.progress, s), position(target.progress, s)) <= effects.archer.range,
    )
    .sort((a, b) => a.id - b.id)[0];
  if (!archer) {
    return false;
  }
  archer.ability!.cooldown = effects.archer.interval;
  effectEvent(s, 'intercept', p.aim, position(archer.progress, s));
  return true;
}
