import { getStarterDeck } from "../cards/cards";
import type { Card } from "../cards/Card";
import { MapNode, generateMap } from "./MapState";
import { temper } from "../cards/forge";
import { getHighestUnlockedAscension } from "./AscensionState";

export const FORGE_COST = 2;
export const REST_HEAL = 5;
export const ALTAR_HEAL = 12;
export const WELL_COST = 2;
export const SPOILS_HEAL = 3;
export const SKIP_HEAL = 6;
export type Offering = "temper" | "lighten" | "burn" | "drink" | "rest";

export class RunState {
  nodes: MapNode[];
  currentNodeId: string | null;
  playerHp: number;
  playerMaxHp: number;
  deck: Card[];
  ascension: number;
  highestUnlocked: number;

  constructor(ascension = 0) {
    this.nodes = generateMap(ascension >= 3);
    this.currentNodeId = null;
    this.deck = getStarterDeck();
    const hpPenalty = ascension >= 2 ? 5 : 0;
    this.playerHp = 25 - hpPenalty;
    this.playerMaxHp = 25 - hpPenalty;
    this.ascension = ascension;
    this.highestUnlocked = getHighestUnlockedAscension();
  }

  get currentNode(): MapNode | null {
    if (this.currentNodeId === null) return null;
    return this.nodes.find((n) => n.id === this.currentNodeId) ?? null;
  }

  get availableNodes(): MapNode[] {
    if (this.currentNodeId === null) {
      return this.nodes.filter((n) => n.tier === 1);
    }
    const cur = this.currentNode;
    if (!cur) return [];
    return cur.connections
      .map((id) => this.nodes.find((n) => n.id === id))
      .filter((n): n is MapNode => n !== undefined && !n.cleared);
  }

  markNodeCleared(nodeId: string): void {
    const node = this.nodes.find((n) => n.id === nodeId);
    if (node) {
      node.cleared = true;
      this.currentNodeId = nodeId;
    }
  }

  heal(amount: number): void {
    this.playerHp = Math.min(this.playerMaxHp, this.playerHp + amount);
  }

  visit(node: MapNode, action: Offering, index = -1): boolean {
    if (!this.availableNodes.includes(node) || node.encounterTemplates.length)
      return false;
    const card = this.deck[index];
    switch (action) {
      case "temper":
      case "lighten":
        if (
          node.kind !== "forge" ||
          !card ||
          card.tempered ||
          this.playerHp <= FORGE_COST
        )
          return false;
        if (action === "lighten" && card.cost <= 1) return false;
        this.deck[index] =
          action === "temper"
            ? temper(card)
            : {
                ...card,
                cost: card.cost - 1,
                tempered: true,
                name: card.name + "−",
              };
        this.playerHp -= FORGE_COST;
        break;
      case "burn":
        if (node.kind !== "altar" || !card || this.deck.length <= 5)
          return false;
        this.deck.splice(index, 1);
        this.heal(ALTAR_HEAL);
        break;
      case "drink":
        if (node.kind !== "well" || this.playerMaxHp <= WELL_COST) return false;
        this.playerMaxHp -= WELL_COST;
        this.playerHp = this.playerMaxHp;
        break;
      case "rest":
        this.heal(REST_HEAL);
        break;
    }
    this.markNodeCleared(node.id);
    return true;
  }

  get isBossCleared(): boolean {
    return this.nodes.some((n) => n.kind === "boss" && n.cleared);
  }
}
