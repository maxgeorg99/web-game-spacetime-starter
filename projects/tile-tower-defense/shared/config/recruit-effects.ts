/** Landed recruits only. Durations are simulation seconds; ranges are tiles. */
export const recruitEffects = {
  warrior: { effect: 'shield', fraction: 0.25 },
  archer: { effect: 'intercept', interval: 5, range: 1.5 },
  lancer: { effect: 'steadfast', controlMultiplier: 0.5 },
  monk: { effect: 'heal', interval: 3, fraction: 0.07, targets: 3, range: 1.5 },
  berserker: { effect: 'frenzy', threshold: 0.5, speedBonus: 0.35 },
  horseman: { effect: 'charge', seconds: 3, speedBonus: 0.4 },
  king: { effect: 'guard', range: 1.5, reduction: 0.15 },
  swordsman: { effect: 'evasion', reduction: 0.4 },
} as const;
export type RecruitEffectUnit = keyof typeof recruitEffects;
export function recruitEffect(kind: string) {
  return recruitEffects[kind as RecruitEffectUnit];
}

/** Existing resource art, used in the comparison and field guide. */
export const recruitEffectIcons = {
  warrior: 'health',
  archer: 'range',
  lancer: 'speed',
  monk: 'health',
  berserker: 'speed',
  horseman: 'speed',
  king: 'health',
  swordsman: 'health',
} as const;
