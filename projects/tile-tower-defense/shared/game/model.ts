import type { CampaignId } from '../config/campaigns';
import type { Contribution, DamageSource, RunStatistics } from './statistics';
import type { AttackType } from '../config/damage';
import type { MageAspect, School } from '../config/magic';
import type { TileId, TowerId, UnitId } from '../config';
export interface Point {
  x: number;
  y: number;
}
export interface Land extends Point {
  kind: TileId;
}
export interface Tower extends Point {
  /** Owner of a shared-island tower, independent of the road it stands on. */
  builder?: number;
  statistics?: Contribution;
  magicVersion?: 1;
  school?: School;
  casts?: number;
  id: number;
  kind: TowerId;
  ranks: Record<string, number>;
  constructionTicks?: number;
  cooldown: number;
  spent: number;
}
export interface Fighter {
  rescue?: { from: number; remaining: number };
  ability?: {
    cast?: number;
    version: 1;
    cooldown: number;
    healLock: number;
    shield: number;
    charge: number;
  };
  /** Departure-frozen expedition stats; old and neutral fighters use unit config. */
  raidSpeed?: number;
  chill?: { source?: DamageSource; remaining: number; strength: number };
  freeze?: number;
  freezeSource?: DamageSource;
  freezeGuard?: number;
  burn?: {
    source?: DamageSource;
    attackType?: AttackType;
    remaining: number;
    dps: number;
    stacks: number;
  };

  /** Expedition origin; absent on neutral enemies and local defenders. */
  captainSlot?: number;
  reward?: number;
  leak?: number;
  id: number;
  kind: UnitId;
  progress: number;
  health: number;
  maxHealth: number;
  cooldown: number;
}
export interface MagicPayload {
  school: MageAspect;
  slow: number;
  slowSeconds: number;
  burnDps: number;
  burnSeconds: number;
  burnStacks: number;
  jumps: number;
  jumpRange: number;
  retention: number;
  freeze: boolean;
  ignite: boolean;
  overcharge: boolean;
  visited: (number | string)[];
  chained?: boolean;
}
export interface Projectile extends Point {
  /** Enemy ids are only unique within one road. */
  targetLane?: number;
  source?: DamageSource;
  attackType?: AttackType;
  origin?: Point;
  magic?: MagicPayload;
  id: number;
  art: string;
  speed: number;
  target: number;
  aim: Point;
  damage: number;
  splash: number;
  ally: boolean;
  age: number;
  launchHeight: number;
}
export interface Impact extends Point {
  holy?: boolean;
  school?: MageAspect;
  from?: Point;
  capstone?: boolean;
  splash: number;
  ally: boolean;
}
export interface State {
  district?: { slot: number; x: number };
  recruitEvents?: (Point & {
    id: number;
    kind: 'heal' | 'intercept';
    target?: number;
    from?: Point;
    remaining: number;
  })[];
  /** Missing on original saves; resolves to Sky Islands. */
  campaign?: CampaignId;
  /** Confirmed kill positions, retained across ticks; IDs are unique within one run. */
  deaths?: (Point & { id: number })[];
  statistics?: RunStatistics;
  version: 2;
  /** 'prepare' is the saved name for an island waiting for the next wave to start. */
  phase: 'prepare' | 'combat' | 'draft' | 'won' | 'lost';
  wave: number;
  /** Absent in legacy saves, which keep the original fixed road. */
  path?: Point[];
  expansions?: number;
  gold: number;
  meat: number;
  lives: number;
  tiles: Land[];
  towers: Tower[];
  enemies: Fighter[];
  recruits: Fighter[];
  offers: TileId[];
  queue: UnitId[];
  spawnIn: number;
  nextId: number;
  kills: number;
  retired: number;
  projectiles: Projectile[];
  impacts: Impact[];
}
export type Command =
  | { type: 'build'; kind: string; x: number; y: number }
  | { type: 'upgrade'; tower: number; node: string }
  | { type: 'sell'; tower: number }
  | { type: 'recruit'; kind: string }
  | { type: 'expand'; kind: string; x: number; y: number }
  | { type: 'start' }
  | { type: 'restart' };
