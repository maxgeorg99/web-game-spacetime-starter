import { pawnSheets } from '../shared/config/pawn-art';
import { crews } from '../shared/config/crews';
import { landmarkArt, uiIcons } from '../shared/config/presentation';
import { assetUrl } from './assets';
import { holyBoltArt } from '../shared/config/towers';
import { unitSheets } from '../shared/config/unit-art';
import {
  factions,
  factionUnits,
  factionBuildings,
  factionTowerSheets,
  factionArt,
} from '../shared/config/factions';
/** Measured strips, square frames, no gaps. Rive experiment art + shared Tiny Swords units. */
export const sheets: Record<string, { size: number; frames: number }> = {
  ...unitSheets,
  ...pawnSheets,
  raider: { size: 192, frames: 8 },
  swarm: { size: 192, frames: 5 },
  siege: { size: 320, frames: 7 },
  squire: { size: 192, frames: 8 },
  ranger: { size: 192, frames: 6 },
  guardian: { size: 320, frames: 12 },
};
export const images = [
  'biome-skies',
  'biome-ground',
  ...Object.values(crews).flatMap(({ A, B }) => [A.art, B.art]),
  'keep',
  'archer',
  'cannon',
  'barracks',
  'mill',
  'rock',
  'arrow',
  'catapult',
  'catapult-avatar',
  'mage-arcane',
  'mage-frost',
  'mage-fire',
  'mage-lightning',
  'monastery',
  holyBoltArt,
  'magic/arcane-bolt',
  'magic/frost-bolt',
  'magic/fire-bolt',
  'magic/fire-icon',
  'magic/lightning-bolt',
  ...Object.keys(landmarkArt),
  uiIcons.gold,
  uiIcons.meat,
  uiIcons.health,
  uiIcons.damage,
  uiIcons.range,
  uiIcons.speed,
  uiIcons.defense,
];
for (const faction of Object.keys(factions) as (keyof typeof factions)[]) {
  for (const [unit, sheet] of Object.entries({ ...factionUnits, ...factionTowerSheets })) {
    sheets[factionArt(unit, faction)] = sheet;
  }
  images.push(...factionBuildings.map((key) => factionArt(key, faction)));
}
export function portrait(key: string) {
  const sheet = sheets[key];
  return sheet
    ? `<span class="portrait" style="background-image:url('${assetUrl(`art/${key}.png`)}');background-size:${sheet.frames * 100}% 100%" aria-hidden="true"></span>`
    : `<img class="portrait" src="${assetUrl(`art/${key}.png`)}" alt="">`;
}
