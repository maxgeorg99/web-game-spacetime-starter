import { teamMap } from '../config/teams';
import { position } from './geometry';
import type { Fighter, Point, State } from './model';
import { pathFor } from './paths';

export interface Target {
  lane: State;
  fighter: Fighter;
  point: Point;
  remaining: number;
}

/** Ephemeral, per fixed step. Never placed in a save. Only one team's roads are visible.
 * Fighter positions remain fixed from projectile resolution through tower acquisition. */
export class Battlefield {
  readonly captains = new Map<number, State>();
  readonly lanes: State[];
  private positions = new Map<State, Target[]>();
  constructor(states: State[]) {
    for (const s of states) {
      if (s.district) {
        this.captains.set(s.district.slot, s);
      }
    }
    this.lanes = states.filter((s) => s.phase !== 'lost');
  }

  /** Only the owning and nearby strips can intersect a circle. Cache each road once.
   * Positions are added lazily, including new spawns after the impact phase. */
  targets(lane: State): Target[] {
    let list = this.positions.get(lane);
    if (!list) {
      list = [];
      this.positions.set(lane, list);
    }
    const end = pathFor(lane).length - 1;
    for (let i = list.length; i < lane.enemies.length; ++i) {
      const fighter = lane.enemies[i];
      list.push({
        lane,
        fighter,
        point: position(fighter.progress, lane),
        remaining: end - fighter.progress,
      });
    }
    return list;
  }
  intersects(lane: State, center: Point, radius: number) {
    return !lane.district || Math.abs(lane.district.x - center.x) <= teamMap.halfWidth + radius;
  }
}

export function targetKey(lane: State, fighter: Fighter) {
  return lane.district ? `${lane.district.slot}:${fighter.id}` : fighter.id;
}
