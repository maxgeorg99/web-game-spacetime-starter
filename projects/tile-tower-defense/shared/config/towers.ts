import type { TowerDef } from './types';

export const holyBoltArt = 'magic/holy-bolt';
export const towers = [
  {
    id: 'watchtower',
    attackType: 'pierce',
    projectile: { art: 'arrow', speed: 7 },
    art: 'archer',
    avatar: 'archer',
    cost: 50,
    damage: 11.2,
    range: 2.6,
    cooldown: 0.7,
    splash: 0,
  },
  {
    id: 'catapult',
    attackType: 'blunt',
    projectile: { art: 'rock', speed: 4 },
    art: 'catapult',
    avatar: 'catapult-avatar',
    cost: 90,
    damage: 24,
    range: 2.9,
    cooldown: 1.8,
    splash: 0.85,
  },
  {
    id: 'sentinel',
    attackType: 'magic',
    projectile: { art: 'magic/arcane-bolt', speed: 6 },
    art: 'mage-arcane',
    avatar: 'mage-arcane',
    cost: 120,
    damage: 16,
    range: 2.8,
    cooldown: 1.1,
    splash: 0,
  },
  {
    id: 'holy',
    attackType: 'divine',
    projectile: { art: holyBoltArt, speed: 300 / 64 },
    art: 'monastery',
    avatar: 'monastery',
    cost: 150,
    damage: 25,
    range: 150 / 64,
    cooldown: 1.5,
    splash: 0,
  },
] as const satisfies readonly TowerDef[];
export type TowerId = (typeof towers)[number]['id'];
