import type Phaser from 'phaser';
import { balance } from '../shared/config';
import type { Faction } from '../shared/config/factions';
import { pawnArt, sheepArt, type PawnPose } from '../shared/config/pawn-art';
import type { Point, State } from '../shared/game/model';
import { pathFor } from '../shared/game/paths';
import { farmStagingCells, recruitmentCells } from '../shared/game/recruitment';
import { income } from '../shared/game/rules';

type Worker = {
  sprite: Phaser.GameObjects.Sprite;
  cell: Point;
  foot: Point;
  route: Point[];
  task: 'toSheep' | 'harvest' | 'return' | 'rest';
  wait: number;
  speed: number;
};

const key = (point: Point) => `${point.x},${point.y}`;
const neighbors = [
  { x: 1, y: 0 },
  { x: -1, y: 0 },
  { x: 0, y: 1 },
  { x: 0, y: -1 },
];
const farmSpeed = 58;

/** Client-side workers illustrate the authoritative meat income. */
export class IslandPawns {
  private workers: Worker[] = [];
  private sheep = new Map<string, Phaser.GameObjects.Sprite>();
  private walkable = new Map<string, Point>();
  private hut?: Point;
  private pastures: Point[] = [];
  private homes: Point[] = [];
  private delivery?: Point;

  constructor(
    private scene: Phaser.Scene,
    private faction: Faction,
    private project: (cell: Point) => Point,
  ) {}

  reset() {
    for (const worker of this.workers) {
      worker.sprite.destroy();
    }
    for (const sheep of this.sheep.values()) {
      sheep.destroy();
    }
    this.workers = [];
    this.sheep.clear();
  }

  sync(state: State, stagedSlots: number[], spawnPawns: boolean) {
    const road = pathFor(state);
    const keep = road.at(-1)!;
    const cells = recruitmentCells(state);
    const spareCells = farmStagingCells(cells);
    const occupied = stagedSlots.flatMap((slot) => {
      const cell = cells[slot % cells.length];
      return cell ? [cell] : [];
    });
    const blocked = new Set([...road.map(key), ...state.towers.map(key), ...occupied.map(key)]);
    const distanceToKeep = (cell: Point) => Math.abs(cell.x - keep.x) + Math.abs(cell.y - keep.y);
    // Allow short detours onto empty land near the keep, never through an occupied slot.
    this.walkable = new Map(
      [...state.tiles, ...cells]
        .filter(
          (cell) =>
            !blocked.has(key(cell)) && (distanceToKeep(cell) <= 5 || spareCells.includes(cell)),
        )
        .map((cell) => [key(cell), cell]),
    );
    this.hut = spareCells.at(-1);
    this.homes = [...this.walkable.values()].filter((cell) => distanceToKeep(cell) === 1);
    // Stop at the keep threshold, short of the road. Team sheep already graze next to it.
    this.delivery = state.district ? { x: keep.x, y: keep.y + 0.5 } : undefined;
    this.pastures = spareCells.length > 1 ? spareCells.slice(0, -1) : spareCells;
    const pastureKeys = new Set(this.pastures.map(key));
    for (const [id, sheep] of this.sheep) {
      if (!pastureKeys.has(id)) {
        sheep.destroy();
        this.sheep.delete(id);
      }
    }
    for (const pasture of this.pastures) {
      if (!this.sheep.has(key(pasture))) {
        const point = this.project(pasture);
        const sheep = this.scene.add
          .sprite(point.x + 12, point.y + 13, sheepArt, 0)
          .setOrigin(0.5, 84 / 128)
          .setScale(0.48)
          .setDepth(280 + point.y / 100);
        this.sheep.set(key(pasture), sheep);
      }
    }

    this.workers = this.workers.filter((worker) => {
      if (!this.walkable.has(key(worker.cell))) {
        worker.sprite.destroy();
        return false;
      }
      const destination = worker.route.at(-1) ?? worker.cell;
      if (
        worker.route.some(
          (cell) =>
            !this.walkable.has(key(cell)) && (!this.delivery || key(cell) !== key(this.delivery)),
        ) ||
        ((worker.task === 'toSheep' || worker.task === 'harvest') &&
          !pastureKeys.has(key(destination)))
      ) {
        worker.foot = this.project(worker.cell);
        worker.route = [];
        worker.wait = 0;
        worker.task = worker.task === 'return' ? 'harvest' : 'rest';
      }
      return true;
    });
    const targetCount = spawnPawns
      ? Math.min(10, 2 + Math.floor((income(state).meat - balance.waveMeat) / 4))
      : 0;
    while (this.workers.length > targetCount) {
      this.workers.pop()!.sprite.destroy();
    }
    while (this.workers.length < targetCount && this.hut) {
      this.create(this.hut, this.workers.length * 350);
    }
  }

  private create(cell: Point, wait: number) {
    const point = this.project(cell);
    const sprite = this.scene.add
      .sprite(point.x, point.y + 8, pawnArt(this.faction, 'idle'), 0)
      .setOrigin(0.5, 135 / 192)
      .setScale(0.48);
    const worker: Worker = {
      sprite,
      cell,
      foot: point,
      route: [],
      task: 'rest',
      wait,
      speed: farmSpeed,
    };
    this.workers.push(worker);
  }

  private findRoute(start: Point, goals: Set<string>): Point[] | undefined {
    if (!this.walkable.has(key(start))) {
      return undefined;
    }
    if (goals.has(key(start))) {
      return [];
    }
    const queue = [{ cell: start, route: [] as Point[] }];
    const visited = new Set([key(start)]);
    for (const { cell, route } of queue) {
      for (const { x, y } of neighbors) {
        const id = key({ x: cell.x + x, y: cell.y + y });
        const next = this.walkable.get(id);
        if (!next || visited.has(id)) {
          continue;
        }
        const steps = [...route, next];
        if (goals.has(id)) {
          return steps;
        }
        visited.add(id);
        queue.push({ cell: next, route: steps });
      }
    }
  }

  private farm(worker: Worker, index: number, delta: number): PawnPose {
    if (worker.task === 'toSheep') {
      worker.task = 'harvest';
      worker.wait = 1250;
      worker.sprite.setFlipX(false);
    }
    worker.wait -= delta;
    if (worker.wait > 0) {
      return worker.task === 'harvest' ? 'harvest' : 'idle';
    }
    const carrying = worker.task === 'harvest' || worker.task === 'return';
    const pasture = this.pastures[index % this.pastures.length];
    if (this.delivery && pasture && key(worker.cell) === key(pasture)) {
      worker.route = [carrying ? this.delivery : pasture];
      worker.task = carrying ? 'return' : 'toSheep';
      worker.speed = farmSpeed;
      return carrying ? 'carry' : 'run';
    }
    const goals = carrying
      ? this.homes.filter((home) => key(home) !== key(worker.cell))
      : pasture
        ? [pasture]
        : [];
    const route = goals.length ? this.findRoute(worker.cell, new Set(goals.map(key))) : undefined;
    if (route?.length) {
      worker.route = route;
      worker.speed = farmSpeed * (0.85 + (index % 4) * 0.07);
      worker.task = carrying ? 'return' : 'toSheep';
      return carrying ? 'carry' : 'run';
    }
    if (!carrying && route) {
      worker.task = 'toSheep';
      return 'idle';
    }
    worker.task = carrying ? 'return' : 'rest';
    worker.wait = 400 + (index % 4) * 170;
    return 'idle';
  }

  update(delta: number, visible: boolean, reducedMotion: boolean) {
    for (const sheep of this.sheep.values()) {
      sheep.setVisible(visible);
      if (visible && !reducedMotion) {
        sheep.play(sheepArt, true);
      } else {
        sheep.anims.stop();
      }
    }
    for (const [index, worker] of this.workers.entries()) {
      const { sprite } = worker;
      sprite.setVisible(visible).setDepth(280 + worker.foot.y / 100 + 0.1);
      if (!visible || reducedMotion) {
        sprite.anims.stop();
        continue;
      }
      let pose: PawnPose;
      if (worker.route.length) {
        const target = this.project(worker.route[0]);
        const dx = target.x - worker.foot.x;
        const dy = target.y - worker.foot.y;
        const distance = Math.hypot(dx, dy);
        const step = Math.min(distance, (worker.speed * delta) / 1000);
        if (dx) {
          sprite.setFlipX(dx < 0);
        }
        const fraction = distance ? step / distance : 1;
        worker.foot = { x: worker.foot.x + dx * fraction, y: worker.foot.y + dy * fraction };
        if (step === distance) {
          const arrived = worker.route.shift()!;
          if (this.walkable.has(key(arrived))) {
            worker.cell = arrived;
          }
        }
        pose = worker.task === 'return' ? 'carry' : 'run';
        if (!worker.route.length && worker.task === 'return') {
          worker.task = 'rest';
          worker.wait = 1700 + (index % 4) * 300;
        }
      } else {
        pose = this.farm(worker, index, delta);
      }
      sprite.setPosition(worker.foot.x, worker.foot.y + 8).play(pawnArt(this.faction, pose), true);
    }
  }
}
