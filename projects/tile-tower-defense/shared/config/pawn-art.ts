import { factions, type Faction } from './factions';

const poses = {
  idle: { frames: 8, rate: 7 },
  run: { frames: 6, rate: 8 },
  carry: { frames: 6, rate: 7 },
  'hammer-run': { frames: 6, rate: 14 },
  hammer: { frames: 3, rate: 10 },
  harvest: { frames: 4, rate: 5 },
};

export type PawnPose = keyof typeof poses;
export const pawnArt = (faction: Faction, pose: PawnPose) => `factions/${faction}/pawns/${pose}`;
export const sheepArt = 'sheep-graze';
export const pawnSheets = {
  ...Object.fromEntries(
    (Object.keys(factions) as Faction[]).flatMap((faction) =>
      (Object.keys(poses) as PawnPose[]).map((pose) => [
        pawnArt(faction, pose),
        { size: 192, ...poses[pose] },
      ]),
    ),
  ),
  [sheepArt]: { size: 128, frames: 12, rate: 7 },
} as Record<string, { size: number; frames: number; rate: number }>;
