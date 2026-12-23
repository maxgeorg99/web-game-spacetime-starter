import type { recruitableUnits } from './bevy-units';
import type { UnitDef } from './types';

/** One continuous island per side. Each road owns a five-column strip of that island. */
export const teamSizes = [2, 3, 4, 5, 6, 7, 8] as const;
export type Side = 'A' | 'B';
export const sides: readonly Side[] = ['A', 'B'];
export const teamMap = {
  halfWidth: 2,
  drafts: 6,
  entrance: -3,
  keep: 3,
  road: [
    [0, -3],
    [0, -2],
    [-1, -2],
    [-1, -1],
    [-1, 0],
    [0, 0],
    [1, 0],
    [2, 0],
    [2, 1],
    [2, 2],
    [1, 2],
    [0, 2],
    [0, 3],
  ],
} as const;
export const districtWidth = teamMap.halfWidth * 2 + 1;
export const teamBalance = {
  // Total staged per enemy road, shared by every attacker for that departure.
  // After these opening waves the usual world reservation limit applies.
  openingRaidSlots: [12, 18, 24, 32, 40],
  rescue: { seconds: 8, warningDistance: 4 },
} as const;

/** Only defenders use these attacks. Raid and neutral versions keep their own stats. */
export const rescueSquads = [
  { unit: 'archer', count: 2, cost: 4, attack: {} },
  { unit: 'warrior', count: 1, cost: 6, attack: { damage: 22, range: 0.6, cooldown: 1 } },
  { unit: 'swordsman', count: 1, cost: 3, attack: { damage: 18, range: 0.55, cooldown: 0.5 } },
] as const satisfies readonly {
  unit: (typeof recruitableUnits)[number]['id'];
  count: number;
  cost: number;
  attack: Partial<Pick<UnitDef, 'damage' | 'range' | 'cooldown'>>;
}[];
export type RescueSquad = (typeof rescueSquads)[number];
