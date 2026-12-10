export const combatBalance = {
  neutralHealthMultiplier: 1.25,
  neutralOpeningHealthMultipliers: [0.75, 0.82, 0.9, 1, 1.08, 1.17],
  recruits: {
    openingHealthMultipliers: [0.5, 0.55, 0.65, 0.82],
    baseHealthMultiplier: 1.25,
    healthPerWave: 0.25,
    healthPerWaveSquared: 0.025,
    baseSpeedMultiplier: 1.15,
    speedPerWave: 0.025,
    maxSpeedBonus: 0.75,
  },
} as const;
