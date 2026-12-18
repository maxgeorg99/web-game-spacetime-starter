import type { Tactic } from "../data/enemies";

export type Intent =
  { kind: "attack"; damage: number } | { kind: "heal"; amount: number };

export class EnemyState {
  hp: number;
  readonly maxHp: number;
  name: string;
  readonly baseDamage: number;
  intent: Intent;
  burnStacks: number;

  constructor(
    name: string,
    hp: number,
    damage: number,
    readonly tactic?: Tactic,
  ) {
    this.name = name;
    this.hp = hp;
    this.maxHp = hp;
    this.baseDamage = damage;
    this.intent = { kind: "attack", damage };
    this.burnStacks = 0;
  }

  takeDamage(raw: number): void {
    this.hp = Math.max(0, this.hp - raw);
  }

  computeIntent(overrideDamage?: number, ascensionExtraDamage = 0): void {
    this.intent = {
      kind: "attack",
      damage: (overrideDamage ?? this.baseDamage) + ascensionExtraDamage,
    };
  }

  planTurn(turn: number, ascensionBonus: number, enraged: boolean): void {
    const even = turn % 2 === 0;
    if (this.tactic === "mend" && !even) {
      this.intent = { kind: "heal", amount: 6 };
      return;
    }
    let attack = this.baseDamage;
    if (this.tactic === "volley" && even) attack *= 2;
    if (this.tactic === "charge" && even) attack += 10;
    if (this.tactic === "rage" && this.hpPercent < 0.5) attack += 6;
    this.computeIntent(attack + (enraged ? 3 : 0), ascensionBonus);
  }

  get isAlive(): boolean {
    return this.hp > 0;
  }

  get hpPercent(): number {
    return this.hp / this.maxHp;
  }
}
