/** Each frontier choice reveals a three-cell road and land on either side. */
export const expansionBalance = {
  segmentLength: 3,
  // A normal right angle spans at least four tiles after six road steps.
  clearance: 4,
  clearanceSteps: 6,
  radius: 12,
  maxTiles: 625,
} as const;
