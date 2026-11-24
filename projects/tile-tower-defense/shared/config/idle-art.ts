/** Shared-library idle strips, measured 2026-11-24: square frames, no gaps.
 * Warrior/Berserker/King 1536×192 (8); Archer/Monk 1152×192 (6);
 * Lancer 3840×320 (12); Horseman 2560×320 (8); Swordsman 4160×320 (13).
 * All four faction variants measured; groundY is the first frame's opaque footprint.
 */
const units = {
  warrior: {
    size: 192,
    frames: 8,
    groundY: 0.7135416666666666,
  },
  archer: {
    size: 192,
    frames: 6,
    groundY: 0.7083333333333334,
  },
  lancer: {
    size: 320,
    frames: 12,
    groundY: 0.61875,
  },
  monk: {
    size: 192,
    frames: 6,
    groundY: 0.6979166666666666,
  },
  berserker: {
    size: 192,
    frames: 8,
    groundY: 0.71875,
  },
  horseman: {
    size: 320,
    frames: 8,
    groundY: 0.69375,
  },
  king: {
    size: 192,
    frames: 8,
    groundY: 0.7135416666666666,
  },
  swordsman: {
    size: 320,
    frames: 13,
    groundY: 0.64375,
  },
} as const;
export const idleSheets: Record<string, { size: number; frames: number; groundY: number }> = {};
export const idleArt: Record<string, string> = {};
for (const faction of ['blue', 'yellow', 'red', 'purple']) {
  for (const [unit, sheet] of Object.entries(units)) {
    const key = `factions/${faction}/idle/${unit}`;
    idleSheets[key] = sheet;
    idleArt[`factions/${faction}/units/${unit}`] = key;
  }
}
