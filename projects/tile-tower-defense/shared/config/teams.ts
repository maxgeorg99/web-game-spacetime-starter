/** One continuous island per side. Each road owns a five-column strip of that island. */
export const teamSizes = [2, 3, 4, 5, 6, 7, 8] as const;
export type Side = 'A' | 'B';
export const sides: readonly Side[] = ['A', 'B'];
export const teamMap = {
  halfWidth: 2,
  drafts: 6,
  entrance: -3,
  keep: 3,
  // Screen coordinates are presentation only. Both teams play the same terrain.
  origins: { A: { x: -1450, y: 0 }, B: { x: 1450, y: 0 } },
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
  openingDraftSeconds: 35,
  // Total staged per enemy road, shared by every attacker for that departure.
  // After these opening waves the usual world reservation limit applies.
  openingRaidSlots: [12, 18, 24, 32, 40],
  // A rescue is a short-lived marching pair. It never uses an airship.
  rescue: { cost: 4, seconds: 8, count: 2, unit: 'archer', warningDistance: 4 },
} as const;
