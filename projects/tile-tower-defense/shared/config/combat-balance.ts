/** First post-playtest balance pass; tune with full matches before treating as final. */
export const combatBalance = {
  neutralHealthMultiplier: 1.25,
  skyOpeningHealthMultipliers: [1, 1, 1, 1, 1.08, 1.17],
  recruits: {
    openingHealthMultiplier: 0.8,
    openingWaves: 3,
    baseHealthMultiplier: 1.25,
    healthPerWave: 0.25,
    healthPerWaveSquared: 0.025,
    baseSpeedMultiplier: 1.15,
    speedPerWave: 0.025,
    maxSpeedBonus: 0.75,
  },
} as const;
