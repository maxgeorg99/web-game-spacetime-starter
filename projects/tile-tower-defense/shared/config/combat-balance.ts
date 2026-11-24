/** First post-playtest balance pass; tune with full matches before treating as final. */
export const combatBalance = {
  neutralHealthMultiplier: 1.25,
  recruits: {
    baseHealthMultiplier: 1.25,
    healthPerWave: 0.25,
    healthPerWaveSquared: 0.025,
    baseSpeedMultiplier: 1.15,
    speedPerWave: 0.025,
    maxSpeedBonus: 0.75,
  },
} as const;
