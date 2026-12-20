import { teamMap } from '../config/teams';
import { recruitmentCells } from './recruitment';
import { road, type TileId } from '../config';
import { expansionBalance } from '../config/expansion';
import type { Land, Point, State } from './model';

export const pathFor = (state?: Pick<State, 'path'>): readonly Point[] => state?.path ?? road;
const equal = (a: Point, b: Point) => a.x === b.x && a.y === b.y;
export interface PathExtension {
  entrance: Point;
  /** Ordered from the new entrance toward the old one. */
  path: Point[];
  land: Point[];
  discovery: Point;
}
/** Each choice reveals two fresh rows. A bend stays inside its district, so adjacent
 * captains can draft concurrently without racing for the same path or income tile. */
function districtExtensions(s: State): PathExtension[] {
  if ((s.expansions ?? 0) >= teamMap.drafts) {
    return [];
  }
  const center = s.district!.x;
  const { x, y } = s.path![0];
  const land: Point[] = [];
  for (let dx = -teamMap.halfWidth; dx <= teamMap.halfWidth; dx++) {
    land.push({ x: center + dx, y: y - 1 }, { x: center + dx, y: y - 2 });
  }
  const ends = x === center ? [center - 1, center + 1] : [center, x];
  return ends.map((end) => {
    const entrance = { x: end, y: y - 2 };
    const path = [entrance, { x: end, y: y - 1 }];
    if (x !== end) {
      path.push({ x, y: y - 1 });
    }
    // A straight extension can pair a discovery with the preceding verge.
    // Always placing it on the far row made adjacency bonuses unreachable.
    const discovery = {
      x: end + Math.sign(end - center || x - center),
      y: end === x ? y - 1 : y - 2,
    };
    return { entrance, path, land, discovery };
  });
}
/** Valid choices never replace buildings, special terrain, or an existing road. */
export function pathExtensions(s: State): PathExtension[] {
  if (!s.path) {
    return [];
  }
  if (s.district) {
    return districtExtensions(s);
  }
  const reserved = recruitmentCells(s);
  const path = s.path;
  const [entry, next] = path;
  const dx = entry.x - next.x,
    dy = entry.y - next.y;
  const choices: PathExtension[] = [];
  for (const direction of [
    { x: dx, y: dy },
    { x: -dy, y: dx },
    { x: dy, y: -dx },
  ]) {
    const segment = Array.from({ length: expansionBalance.segmentLength }, (_, i) => ({
      x: entry.x + direction.x * (i + 1),
      y: entry.y + direction.y * (i + 1),
    }));
    if (
      segment.some(
        (p) =>
          reserved.some((q) => equal(p, q)) ||
          s.path!.some((q) => equal(p, q)) ||
          s.towers.some((q) => equal(p, q)) ||
          s.tiles.some((q) => equal(p, q) && q.kind !== 'meadow'),
      )
    ) {
      continue;
    }
    // Keep an ordinary corner, but reject hairpins and near-loops even
    // when the verges leave a gap between the two stretches of road.
    if (
      segment.some((p, index) =>
        path.some((q, oldIndex) => {
          const steps = index + 1 + oldIndex;
          const dx = p.x - q.x,
            dy = p.y - q.y;
          if (steps > 1 && Math.abs(dx) + Math.abs(dy) === 1) {
            return true;
          }
          // A compact starting layout or older save must still be able to grow outward.
          const squared = dx * dx + dy * dy;
          return (
            steps >= expansionBalance.clearanceSteps &&
            squared < expansionBalance.clearance ** 2 &&
            squared <= (entry.x - q.x) ** 2 + (entry.y - q.y) ** 2
          );
        }),
      )
    ) {
      continue;
    }
    // Expand into fog rather than laying a new road across the existing island.
    // One existing meadow cell may connect a turn through the previous segment's verge.
    if (
      segment.filter((p) => !s.tiles.some((q) => equal(p, q))).length <
        expansionBalance.segmentLength - 1 ||
      s.tiles.some((p) => equal(p, segment[segment.length - 1]))
    ) {
      continue;
    }
    const patch = segment.flatMap((p) =>
      [-1, 0, 1].map((offset) => ({
        x: p.x - direction.y * offset,
        y: p.y + direction.x * offset,
      })),
    );
    if (
      patch.some(
        (p) => Math.abs(p.x) > expansionBalance.radius || Math.abs(p.y) > expansionBalance.radius,
      )
    ) {
      continue;
    }
    const land = patch.filter(
      (p) => !s.tiles.some((q) => equal(p, q)) && !reserved.some((q) => equal(p, q)),
    );
    const entrance = segment[segment.length - 1];
    // Leave the entrance's two side cells free for the next directional choice.
    const discovery = [...land]
      .reverse()
      .find(
        (p) =>
          !segment.some((q) => equal(p, q)) &&
          Math.abs(p.x - entrance.x) + Math.abs(p.y - entrance.y) >= 2,
      );
    if (!discovery || s.tiles.length + land.length > expansionBalance.maxTiles) {
      continue;
    }
    choices.push({ entrance, path: segment.reverse(), land, discovery });
  }
  return choices;
}
export function extensionAt(s: State, point: Point): PathExtension | undefined {
  return pathExtensions(s).find((option) => equal(option.entrance, point));
}
export function extensionLand(option: PathExtension, kind: TileId): Land[] {
  return option.land.map((p) => ({ ...p, kind: equal(p, option.discovery) ? kind : 'meadow' }));
}
/** Prepending preserves every existing fighter's world position, including arriving expeditions. */
export function applyExtension(s: State, option: PathExtension, kind: TileId) {
  s.path = [...option.path, ...pathFor(s)];
  s.tiles.push(...extensionLand(option, kind));
  s.expansions = (s.expansions ?? 0) + 1;
  for (const fighter of [...s.enemies, ...s.recruits]) {
    fighter.progress += option.path.length;
  }
}
