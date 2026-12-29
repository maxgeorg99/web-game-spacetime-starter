import { spacedSprites } from './sprite-spacing';
import type Phaser from 'phaser';
import { balance } from '../shared/config';
import type { Faction } from '../shared/config/factions';
import { pawnArt, sheepArt, type PawnPose } from '../shared/config/pawn-art';
import { worldIslands } from '../shared/config/world';
import type { Point, State, Tower } from '../shared/game/model';
import { pathFor } from '../shared/game/paths';
import { farmStagingCells, recruitmentCells } from '../shared/game/recruitment';
import { income } from '../shared/game/rules';

type Worker = {
  sprite: Phaser.GameObjects.Sprite;
  faction: Faction;
  cell: Point;
  foot: Point;
  spacing: number;
  route: Point[];
  task: 'toSheep' | 'harvest' | 'return' | 'rest';
  wait: number;
  speed: number;
  tower?: number;
  temporary?: boolean;
};

const key = (point: Point) => `${point.x},${point.y}`;
const neighbors = [
  { x: 1, y: 0 },
  { x: -1, y: 0 },
  { x: 0, y: 1 },
  { x: 0, y: -1 },
];
const farmSpeed = 58;
const minimumBuildSpeed = 100;

/** Client-side workers illustrate the authoritative income and construction timers. */
export class IslandPawns {
  private workers: Worker[] = [];
  private sheep = new Map<string, Phaser.GameObjects.Sprite>();
  private ground = new Map<string, Point>();
  private walkable = new Map<string, Point>();
  private hut?: Point;
  private sites = new Map<number, Tower>();
  private pastures: Point[] = [];
  private homes: Point[] = [];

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
    this.sites = new Map(
      state.towers
        .filter((tower) => spawnPawns && tower.constructionTicks)
        .map((tower) => [tower.id, tower]),
    );
    const cells = recruitmentCells(state);
    const spareCells = farmStagingCells(cells);
    const occupied = stagedSlots.flatMap((slot) => {
      const cell = cells[slot % cells.length];
      return cell ? [cell] : [];
    });
    const blocked = new Set([...road.map(key), ...state.towers.map(key), ...occupied.map(key)]);
    this.ground = new Map(
      state.tiles.filter((tile) => !blocked.has(key(tile))).map((tile) => [key(tile), tile]),
    );
    const distanceToKeep = (cell: Point) => Math.abs(cell.x - keep.x) + Math.abs(cell.y - keep.y);
    // Allow short detours onto empty land near the keep, never through an occupied slot.
    this.walkable = new Map(
      [...this.ground.values(), ...cells]
        .filter(
          (cell) =>
            !blocked.has(key(cell)) && (distanceToKeep(cell) <= 5 || spareCells.includes(cell)),
        )
        .map((cell) => [key(cell), cell]),
    );
    this.hut = spareCells.at(-1);
    this.homes = [...this.walkable.values()].filter((cell) => distanceToKeep(cell) === 1);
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
      if (
        worker.tower !== undefined &&
        (!this.sites.has(worker.tower) ||
          (!worker.temporary &&
            (blocked.has(key(worker.cell)) || worker.route.some((cell) => blocked.has(key(cell))))))
      ) {
        if (worker.temporary) {
          worker.sprite.destroy();
          return false;
        }
        worker.tower = undefined;
        worker.route = [];
        worker.wait = 0;
        worker.task = 'rest';
      }
      if (worker.tower === undefined && !this.walkable.has(key(worker.cell))) {
        worker.sprite.destroy();
        return false;
      }
      const destination = worker.route.at(-1) ?? worker.cell;
      if (
        worker.tower === undefined &&
        (worker.route.some((cell) => !this.walkable.has(key(cell))) ||
          ((worker.task === 'toSheep' || worker.task === 'harvest') &&
            !pastureKeys.has(key(destination))))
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
    let regularCount = this.workers.filter((worker) => !worker.temporary).length;
    for (let i = this.workers.length - 1; regularCount > targetCount && i >= 0; i--) {
      const worker = this.workers[i];
      if (!worker.temporary && worker.tower === undefined) {
        worker.sprite.destroy();
        this.workers.splice(i, 1);
        regularCount--;
      }
    }
    for (let i = regularCount; i < targetCount && this.hut; i++) {
      this.create(this.hut, this.faction, false, i * 350);
    }

    for (const [id, tower] of this.sites) {
      if (this.workers.some((worker) => worker.tower === id)) {
        continue;
      }
      const faction =
        tower.builder === undefined ? this.faction : worldIslands[tower.builder].faction;
      const approaches = new Set(
        neighbors.map(({ x, y }) => key({ x: tower.x + x, y: tower.y + y })),
      );
      let assignment: { worker: Worker; route: Point[] } | undefined;
      for (const worker of this.workers) {
        if (worker.tower !== undefined || worker.faction !== faction) {
          continue;
        }
        const route = this.findRoute(worker.cell, approaches);
        if (route && (!assignment || route.length < assignment.route.length)) {
          assignment = { worker, route };
        }
      }
      if (!assignment) {
        const start = [...this.ground.values()].find((cell) => approaches.has(key(cell))) ?? tower;
        assignment = { worker: this.create(start, faction, true, 0), route: [] };
      }
      const { worker, route } = assignment;
      const approach = route.at(-1) ?? worker.cell;
      // Enter just far enough to reach the foundation with the hammer.
      const edge = { x: (approach.x + tower.x) / 2, y: (approach.y + tower.y) / 2 };
      worker.tower = id;
      worker.route = [...route, edge];
      const seconds = Math.max(0.12, tower.constructionTicks! * balance.tickSeconds - 0.4);
      let from = worker.foot;
      let distance = 0;
      for (const cell of worker.route) {
        const to = this.project(cell);
        distance += Math.hypot(to.x - from.x, to.y - from.y);
        from = to;
      }
      worker.speed = Math.max(minimumBuildSpeed, distance / seconds);
    }
  }

  private create(cell: Point, faction: Faction, temporary: boolean, wait: number) {
    const point = this.project(cell);
    const sprite = this.scene.add
      .sprite(point.x, point.y + 8, pawnArt(faction, 'idle'), 0)
      .setOrigin(0.5, 135 / 192)
      .setScale(0.48);
    const worker: Worker = {
      sprite,
      cell,
      foot: point,
      spacing: 0,
      faction,
      temporary,
      route: [],
      task: 'rest',
      wait,
      speed: farmSpeed,
    };
    this.workers.push(worker);
    return worker;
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
      sprite.setVisible(visible);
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
          if (this.walkable.has(key(arrived)) || this.ground.has(key(arrived))) {
            worker.cell = arrived;
          }
        }
        pose =
          worker.tower !== undefined ? 'hammer-run' : worker.task === 'return' ? 'carry' : 'run';
        if (!worker.route.length && worker.task === 'return' && worker.tower === undefined) {
          worker.task = 'rest';
          worker.wait = 1700 + (index % 4) * 300;
        }
      } else if (worker.tower !== undefined) {
        const tower = this.sites.get(worker.tower)!;
        sprite.setFlipX(this.project(tower).x < worker.foot.x);
        pose = 'hammer';
      } else {
        pose = this.farm(worker, index, delta);
      }
      sprite.play(pawnArt(worker.faction, pose), true);
    }
    if (visible) {
      const points = spacedSprites(
        this.workers.map((worker) => worker.foot),
        23,
        9,
      );
      const blend = reducedMotion ? 1 : 1 - Math.exp(-delta / 120);
      for (const [index, worker] of this.workers.entries()) {
        const offset = points[index].x - worker.foot.x;
        worker.spacing += (offset - worker.spacing) * blend;
        worker.sprite
          .setPosition(worker.foot.x + worker.spacing, worker.foot.y + 8)
          .setDepth(280 + worker.foot.y / 100 + 0.1);
      }
    }
  }
}
