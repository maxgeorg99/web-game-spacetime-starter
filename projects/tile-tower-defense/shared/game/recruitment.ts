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
    const x = state.district.x - teamMap.halfWidth;
    return Array.from({ length: districtWidth * 2 }, (_, i) => ({
      x: x + (i % districtWidth),
      y: teamMap.keep + 1 + Math.floor(i / districtWidth),
    }));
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
