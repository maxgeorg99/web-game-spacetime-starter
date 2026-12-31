import { districtWidth, teamMap } from '../config/teams';
import { recruitmentEdge } from '../config/recruitment';
import { recruitableUnits } from '../config/bevy-units';
import type { Point, State } from './model';
import type { WorldSeat } from './world';

const same = (a: Point, b: Point) => a.x === b.x && a.y === b.y;
/** Reserved ground is separate from economy/discovery tiles. Preserve occupied legacy cells. */
export function recruitmentCells(state: State): Point[] {
  if (!state.path) {
    return [];
  }
  if (state.district) {
    const center = state.district.x;
    const near = teamMap.keep + 1;
    const far = near + 1;
    const soldiers = Array.from(
      { length: districtWidth },
      (_, i) => center - teamMap.halfWidth + i,
    ).filter((x) => x !== center);
    // Eight troop positions flank a private livestock lane leading straight to the keep.
    return [
      ...soldiers.map((x) => ({ x, y: near })),
      ...soldiers.map((x) => ({ x, y: far })),
      { x: center, y: near },
      { x: center, y: far },
    ];
  }
  return recruitmentEdge.filter(
    (cell) =>
      !state.path!.some((point) => same(point, cell)) &&
      !state.towers.some((tower) => same(tower, cell)) &&
      !state.tiles.some((tile) => same(tile, cell) && tile.kind !== 'meadow'),
  );
}
export function farmStagingCells(cells: Point[]): Point[] {
  return cells.slice(recruitableUnits.length);
}
export function isRecruitmentCell(state: State, point: Point): boolean {
  return recruitmentCells(state).some((cell) => same(cell, point));
}
/** Visual stacks combine unit kinds only; saved purchase targets and ship manifests stay intact. */
export function recruitmentStacks(seat: WorldSeat) {
  return recruitableUnits.flatMap((unit, slot) => {
    const count = (seat.staging ?? []).filter((troop) => troop.unit === unit.id).length;
    return count ? [{ unit: unit.id, count, slot }] : [];
  });
}
