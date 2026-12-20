import { airshipPresentation } from '../shared/config/presentation';
import { districtWidth, teamMap, type Side } from '../shared/config/teams';
import type { Point } from '../shared/game/model';

const halfWidth = 46;
const halfHeight = 23;

/** The origin stays fixed for the whole match, even when one side drafts first.
 * Reserve both rows of each draft and four half-tiles of open sky on either side. */
export function crewOrigin(side: Side, size: number): Point {
  const edge = Math.ceil(((size - 1) * districtWidth) / 2) + teamMap.halfWidth;
  const front = teamMap.entrance - 2 * teamMap.drafts;
  const innerTip = (edge - front + 1) * halfWidth;
  const offset = innerTip + 4 * halfWidth;
  return { x: side === 'A' ? -offset : offset, y: 0 };
}

/** Mirror the isometric grid in screen space. Saved tiles, range and progress
 * stay in the same coordinates on both islands. */
export function projectTile(origin: Point, mirrored: boolean, tile: Point): Point {
  return {
    x: origin.x + 500 + (tile.x - tile.y) * (mirrored ? -halfWidth : halfWidth),
    y: origin.y + 302 + (tile.x + tile.y) * halfHeight,
  };
}

export function pickTile(origin: Point, mirrored: boolean, x: number, y: number): Point {
  const horizontal = (x - origin.x - 500) / (mirrored ? -2 * halfWidth : 2 * halfWidth);
  const vertical = (y - origin.y - 302) / (2 * halfHeight);
  return { x: Math.round(horizontal + vertical), y: Math.round(vertical - horizontal) };
}

/** Opposite raids leave at the same instant. Give them different cruising
 * heights so reciprocal flights pass above one another instead of merging. */
export function flightLift(progress: number, side?: Side): number {
  const height =
    airshipPresentation.cruiseLift + (side === 'A' ? airshipPresentation.opposingSeparation : 0);
  return Math.sin(progress * Math.PI) * height;
}
