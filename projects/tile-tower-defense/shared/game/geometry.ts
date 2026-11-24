import { pathFor } from './paths';
import type { Point, State } from './model';
export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
export function position(progress: number, state?: State): Point {
  const road = pathFor(state);
  const i = Math.min(road.length - 1, Math.max(0, Math.floor(progress))),
    a = road[i],
    b = road[Math.min(i + 1, road.length - 1)],
    f = Math.max(0, progress - i);
  return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
}
