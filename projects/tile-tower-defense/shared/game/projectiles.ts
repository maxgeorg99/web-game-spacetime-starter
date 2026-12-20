import { interceptProjectile } from './recruit-effects';
import { dealDamage, type DamageSource } from './statistics';
import { damageMultiplier, type AttackType } from '../config/damage';
import { holyBoltArt, unitDef } from '../config';
import type { ProjectileDef } from '../config';
import { magicBalance } from '../config/magic';
import { combatBalance } from '../config/combat-balance';
import type { Fighter, MagicPayload, Point, Projectile, State } from './model';
import { distance, position } from './rules';
import { applyMagic } from './magic';

export function launch(
  state: State,
  from: Point,
  target: Fighter,
  definition: ProjectileDef,
  damage: number,
  splash: number,
  ally: boolean,
  launchHeight: number,
  magic?: MagicPayload,
  attackType?: AttackType,
  source?: DamageSource,
) {
  state.projectiles.push({
    source,
    id: state.nextId++,
    x: from.x,
    y: from.y,
    origin: { x: from.x, y: from.y },
    target: target.id,
    aim: position(target.progress, state),
    art: definition.art,
    speed: definition.speed,
    damage,
    ...(attackType ? { attackType } : {}),
    splash,
    ally,
    age: 0,
    launchHeight,
    ...(magic ? { magic } : {}),
  });
}

/** All impact damage, statuses and deterministic jump selection execute on the authority. */
export function advanceProjectiles(state: State, delta: number) {
  const surviving: Projectile[] = [],
    chained: Projectile[] = [];
  for (const projectile of state.projectiles) {
    const opponents = projectile.ally ? state.enemies : state.recruits;
    const target = opponents.find((unit) => unit.id === projectile.target && unit.health > 0);
    if (target) {
      projectile.aim = position(target.progress, state);
    }
    const remaining = distance(projectile, projectile.aim);
    projectile.age += delta;
    if (remaining <= projectile.speed * delta) {
      if (interceptProjectile(state, projectile, target)) {
        continue;
      }
      for (const unit of opponents) {
        if (unit.health <= 0) {
          continue;
        }
        const direct = unit.id === target?.id;
        if (!direct && !projectile.splash) {
          continue;
        }
        const radius = direct ? 0 : distance(position(unit.progress, state), projectile.aim);
        if (radius <= projectile.splash) {
          const { centre, edge } = combatBalance.catapultSplash;
          const power =
            !direct && projectile.source?.kind === 'catapult'
              ? centre - ((centre - edge) * radius) / projectile.splash
              : 1;
          dealDamage(
            state,
            unit,
            projectile.damage *
              power *
              damageMultiplier(projectile.attackType, unitDef(unit.kind).defenseType),
            projectile.ally,
            projectile.source,
            unit.id !== target?.id,
          );
          if (unit.id === target?.id && projectile.magic) {
            applyMagic(unit, projectile.magic, projectile.attackType, projectile.source);
          }
        }
      }
      const spell = projectile.magic;
      const ignition = !!target && !!spell?.ignite && !spell.chained;
      if (ignition) {
        for (const unit of opponents) {
          if (
            unit.health > 0 &&
            distance(position(unit.progress, state), projectile.aim) <= magicBalance.igniteRadius
          ) {
            dealDamage(
              state,
              unit,
              projectile.damage *
                damageMultiplier(projectile.attackType, unitDef(unit.kind).defenseType),
              projectile.ally,
              projectile.source,
              unit.id !== target?.id,
            );
          }
        }
      }
      state.impacts.push({
        ...projectile.aim,
        splash: ignition ? magicBalance.igniteRadius : projectile.splash,
        ally: projectile.ally,
        ...(projectile.art === holyBoltArt ? { holy: true } : {}),
        ...(spell
          ? {
              school: ignition ? 'fire' : spell.school,
              capstone: ignition || spell.freeze || spell.overcharge,
              ...(spell.school === 'lightning' ? { from: projectile.origin } : {}),
            }
          : {}),
      });
      if (target && spell && spell.jumps > 0) {
        const visited = [...spell.visited, target.id];
        const next = opponents
          .filter(
            (unit) =>
              unit.health > 0 &&
              !visited.includes(unit.id) &&
              distance(position(unit.progress, state), projectile.aim) <= spell.jumpRange,
          )
          .sort(
            (a, b) =>
              distance(position(a.progress, state), projectile.aim) -
                distance(position(b.progress, state), projectile.aim) || a.id - b.id,
          )[0];
        if (next) {
          chained.push({
            ...projectile,
            ...projectile.aim,
            origin: { ...projectile.aim },
            id: state.nextId++,
            target: next.id,
            aim: position(next.progress, state),
            age: 0,
            launchHeight: 12,
            art: 'magic/lightning-bolt',
            damage: projectile.damage * spell.retention,
            splash: 0,
            magic: {
              ...spell,
              school: 'lightning',
              jumps: spell.jumps - 1,
              visited,
              chained: true,
              freeze: false,
              ignite: false,
            },
          });
        }
      }
      continue;
    }
    if (projectile.age > 5) {
      continue;
    }
    const travel = (projectile.speed * delta) / remaining;
    projectile.x += (projectile.aim.x - projectile.x) * travel;
    projectile.y += (projectile.aim.y - projectile.y) * travel;
    surviving.push(projectile);
  }
  // New jumps start on the next tick, avoiding lost inserts or unbounded same-tick chains.
  state.projectiles = [...surviving, ...chained];
}
