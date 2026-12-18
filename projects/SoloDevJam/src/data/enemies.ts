// Every enemy template maps to its own dedicated spritesheet (keyPrefix "enemy-{spriteKey}").
// displaySize is the rendered px square in combat.

export type Tactic = "volley" | "mend" | "rage" | "charge";

export interface EnemyTemplate {
  tactic?: Tactic;
  name: string;
  spriteKey: string;
  hp: number;
  damage: number;
  displaySize: number; // height used for hp-bar positioning
  displayW?: number; // width override for non-square sprites
  isStatic?: boolean; // plain image — no spritesheet animations
  phase2Key?: string; // texture key to swap to when hp < 40%
}

function e(
  name: string,
  spriteKey: string,
  hp: number,
  damage: number,
  displaySize: number,
  tactic?: Tactic,
): EnemyTemplate {
  return { name, spriteKey, hp, damage, displaySize, tactic };
}

export const Imp = e("Tithe Imp", "imp", 24, 5, 305, "volley");
export const Bat = e("Grave Bat", "bat", 20, 7, 240);
export const Cantor = e("Bone Cantor", "skeletonmage", 22, 6, 235, "mend");
export const Golem = e("Stone Golem", "stonegolem", 46, 9, 390, "rage");
export const Gargoyle = e("Gallows Gargoyle", "gargoyle", 53, 8, 320, "charge");
const Skull = e("Rattling Skull", "skull", 22, 7, 245);
const Spider = e("Vein Weaver", "spider", 18, 8, 220);
const Werewolf = e("Marrow Hound", "werewolf", 44, 13, 285);
const Minotaur = e("Horned Warden", "minotaur", 48, 13, 310);
const Dragon = e("Dragon", "dragon", 80, 15, 275);
const Cerberus = e("Cerberus", "cerberus", 80, 14, 275);

const Agna: EnemyTemplate = {
  name: "Agna",
  spriteKey: "boss-agna-1",
  hp: 90,
  damage: 16,
  displaySize: 370,
  displayW: 332,
  isStatic: true,
  phase2Key: "boss-agna-2",
};
const FinalBoss: EnemyTemplate = {
  name: "The Dark One",
  spriteKey: "boss-finalboss-1",
  hp: 100,
  damage: 18,
  displaySize: 370,
  displayW: 368,
  isStatic: true,
  phase2Key: "boss-finalboss-2",
};

export const TACTICS: Record<Tactic, string> = {
  volley: "Double damage on even turns",
  mend: "Heals all foes for 6 on odd turns",
  rage: "+6 damage below half health",
  charge: "+10 damage on even turns",
};

// ─── Encounter pools ──────────────────────────────────────────────────────────

export type Encounter = EnemyTemplate[];

export const COMBAT_ENCOUNTERS: Encounter[] = [
  [Skull],
  [Bat],
  [Spider],
  [Skull, Bat],
  [Spider, Skull],
  [Imp, Bat],
  [Bat, Bat, Skull],
];

export const ELITE_ENCOUNTERS: Encounter[] = [
  [Minotaur],
  [Werewolf],
  [Golem, Bat],
  [Gargoyle, Skull],
  [Minotaur, Imp],
  [Werewolf, Cantor],
];

export const BOSS_ENCOUNTERS: Encounter[] = [
  [Dragon],
  [Cerberus],
  [Agna],
  [FinalBoss],
];

export function pickCombatEncounter(solo = false): Encounter {
  const pool = solo
    ? COMBAT_ENCOUNTERS.filter((group) => group.length === 1)
    : COMBAT_ENCOUNTERS;
  return pool[Math.floor(Math.random() * pool.length)];
}

export function pickEliteEncounter(): Encounter {
  return ELITE_ENCOUNTERS[Math.floor(Math.random() * ELITE_ENCOUNTERS.length)];
}

export function pickBossEncounter(): Encounter {
  return BOSS_ENCOUNTERS[Math.floor(Math.random() * BOSS_ENCOUNTERS.length)];
}

const TIER_SCALE: Record<number, number> = {
  1: 0.7,
  2: 0.85,
  4: 1.0,
  5: 1.15,
};

export function scaleForTier(tier: number): number {
  return TIER_SCALE[tier] ?? 1.0;
}
