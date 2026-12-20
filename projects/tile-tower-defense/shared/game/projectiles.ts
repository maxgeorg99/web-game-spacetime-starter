import { Battlefield, targetKey } from './battlefield';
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
  targetState: State = state,
) {
  state.projectiles.push({
    source,
    id: state.nextId++,
    x: from.x,
    y: from.y,
    origin: { x: from.x, y: from.y },
    target: target.id,
    ...(targetState.district ? { targetLane: targetState.district.slot } : {}),
    aim: position(target.progress, targetState),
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

interface Victim {
  lane: State;
  fighter: Fighter;
  radius: number;
}
function* within(
  field: Battlefield,
  projectile: Projectile,
  lane: State,
  radius: number,
): Generator<Victim> {
  if (!projectile.ally) {
    for (const fighter of lane.recruits) {
      if (fighter.health <= 0) {
        continue;
      }
      const d = distance(position(fighter.progress, lane), projectile.aim);
      if (d <= radius) {
        yield { lane, fighter, radius: d };
      }
    }
    return;
  }
  for (const road of field.lanes) {
    if (!field.intersects(road, projectile.aim, radius)) {
      continue;
    }
    for (const candidate of field.targets(road)) {
      if (candidate.fighter.health <= 0) {
        continue;
      }
      const d = distance(candidate.point, projectile.aim);
      if (d <= radius) {
        yield { lane: road, fighter: candidate.fighter, radius: d };
      }
    }
  }
}

/** All impact damage, statuses and deterministic jump selection execute on the authority. */
export function advanceProjectiles(state: State, delta: number, field = new Battlefield([state])) {
  const surviving: Projectile[] = [],
    chained: Projectile[] = [];
  for (const projectile of state.projectiles) {
    const lane =
      projectile.targetLane === undefined ? state : field.captains.get(projectile.targetLane);
    if (!lane || lane.phase === 'lost') {
      continue;
    }
    const opponents = projectile.ally ? lane.enemies : lane.recruits;
    const target = opponents.find((unit) => unit.id === projectile.target && unit.health > 0);
    if (target) {
      projectile.aim = position(target.progress, lane);
    }
    const remaining = distance(projectile, projectile.aim);
    projectile.age += delta;
    if (remaining <= projectile.speed * delta) {
      if (interceptProjectile(lane, projectile, target)) {
        continue;
      }
      const hit = (victim: State, unit: Fighter, power: number) => {
        dealDamage(
          victim,
          unit,
          projectile.damage *
            power *
            damageMultiplier(projectile.attackType, unitDef(unit.kind).defenseType),
          projectile.ally,
          projectile.source,
          unit !== target,
          field,
        );
      };
      if (projectile.splash) {
        const { centre, edge } = combatBalance.catapultSplash;
        for (const victim of within(field, projectile, lane, projectile.splash)) {
          const power =
            victim.fighter !== target && projectile.source?.kind === 'catapult'
              ? centre - ((centre - edge) * victim.radius) / projectile.splash
              : 1;
          hit(victim.lane, victim.fighter, power);
        }
      } else if (target) {
        hit(lane, target, 1);
      }
      const spell = projectile.magic;
      if (target && spell) {
        applyMagic(target, spell, projectile.attackType, projectile.source);
      }
      const ignition = !!target && !!spell?.ignite && !spell.chained;
      if (ignition) {
        for (const victim of within(field, projectile, lane, magicBalance.igniteRadius)) {
          hit(victim.lane, victim.fighter, 1);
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
        const visited = [...spell.visited, targetKey(lane, target)];
        let next: Victim | undefined;
        for (const option of within(field, projectile, lane, spell.jumpRange)) {
          if (visited.includes(targetKey(option.lane, option.fighter))) {
            continue;
          }
          // Roads iterate in stable seat order. Break ties within one road by fighter id.
          if (
            !next ||
            option.radius < next.radius ||
            (option.radius === next.radius &&
              option.lane === next.lane &&
              option.fighter.id < next.fighter.id)
          ) {
            next = option;
          }
        }
        if (next) {
          chained.push({
            ...projectile,
            ...projectile.aim,
            origin: { ...projectile.aim },
            id: state.nextId++,
            target: next.fighter.id,
            ...(next.lane.district ? { targetLane: next.lane.district.slot } : {}),
            aim: position(next.fighter.progress, next.lane),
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
