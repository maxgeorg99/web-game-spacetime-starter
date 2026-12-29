import type { Point } from '../shared/game/model';

/** Separate crowded sprite feet horizontally, with a small cap to keep the formation compact. */
export function spacedSprites<T extends Point>(
  points: T[],
  clearance: number,
  maxOffset: number,
): T[] {
  const sorted = points
    .map((point, index) => ({ point, index }))
    .sort((a, b) => a.point.x - b.point.x || a.point.y - b.point.y || a.index - b.index);
  const pushes = points.map(() => 0);
  for (const [index, left] of sorted.entries()) {
    for (let i = index + 1; i < sorted.length; i++) {
      const right = sorted[i];
      const dx = right.point.x - left.point.x;
      if (dx >= clearance) {
        break;
      }
      const dy = (right.point.y - left.point.y) * 2;
      const push = Math.max(0, clearance - Math.hypot(dx, dy)) / 2;
      pushes[left.index] -= push;
      pushes[right.index] += push;
    }
  }
  return points.map((point, index) => ({
    ...point,
    x: point.x + maxOffset * Math.tanh(pushes[index] / maxOffset),
  }));
}
