export const combatBalance = {
  // Protection fades with road distance, so slowing a unit cannot exhaust it.
  entranceWard: { tiles: 4, reduction: 0.8 },
  // Once income tiles are online, kills fund upgrades more slowly.
  bounty: { fullWaves: 4, laterFraction: 0.5 },
  // Boulders hit hardest at the centre, with no limit on victims.
  catapultSplash: { centre: 0.6, edge: 0.2 },
  neutralHealthMultiplier: 1.25,
  neutralOpeningHealthMultipliers: [0.75, 0.82, 0.9, 1, 1.08, 1.17],
  recruits: {
    openingHealthMultipliers: [0.5, 0.55, 0.65, 0.82],
    baseHealthMultiplier: 1.25,
    healthPerWave: 0.25,
    healthPerWaveSquared: 0.025,
    baseSpeedMultiplier: 1,
    speedPerWave: 0.02,
    maxSpeedBonus: 0.6,
  },
} as const;
