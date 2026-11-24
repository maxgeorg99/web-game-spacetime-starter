import type { Faction } from './factions';
/** Measured: 2112×192, eleven 192px square frames, no margins or spacing. */
export const recruitEffectSheets: Record<string, { size: number; frames: number }> =
  Object.fromEntries(
    ['blue', 'red', 'yellow', 'purple'].flatMap((faction) =>
      ['monk-heal', 'monk-heal-effect'].map((name) => [
        `factions/${faction}/abilities/${name}`,
        { size: 192, frames: 11 },
      ]),
    ),
  );
export const monkHealArt = (faction: Faction) => `factions/${faction}/abilities/monk-heal`;
export const monkHealEffectArt = (faction: Faction) =>
  `factions/${faction}/abilities/monk-heal-effect`;
