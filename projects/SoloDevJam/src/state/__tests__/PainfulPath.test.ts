import { describe, it, expect } from "vitest";
import {
  Cantor,
  Golem,
  Gargoyle,
  Imp,
  type EnemyTemplate,
} from "../../data/enemies";
import { getCard } from "../../cards/cards";
import { temper } from "../../cards/forge";
import { EnemyState } from "../EnemyState";
import { EnemyGroup } from "../EnemyGroup";
import { RunState } from "../RunState";
import { generateMap, type MapNode } from "../MapState";

function firstBargain(lane = 0) {
  const run = new RunState();
  run.markNodeCleared(run.availableNodes[0].id);
  run.markNodeCleared(run.availableNodes[lane].id);
  return run;
}

describe("The Painful Path", () => {
  it.each([false, true])(
    "every path has five battles, two bargains and a boss ending (more elites %s)",
    (more) => {
      const map = generateMap(more);
      function walk(node: MapNode, battles: number) {
        const { speaker, opening, reply } = node.dialogue;
        expect(speaker).toBeTruthy();
        for (const line of [opening, reply]) {
          expect(line.length).toBeGreaterThan(0);
          expect(line.length).toBeLessThanOrEqual(42);
        }
        if (node.encounterTemplates.length)
          expect(speaker).toBe(node.encounterTemplates[0].name);
        if (node.encounterTemplates.length) battles++;
        if (!node.connections.length) {
          expect(node.kind).toBe("boss");
          expect(node.tier).toBe(7);
          expect(battles).toBe(5);
          return;
        }
        for (const id of node.connections) {
          const next = map.find((n) => n.id === id)!;
          expect(next.tier).toBe(node.tier + 1);
          walk(next, battles);
        }
      }
      walk(map[0], 0);
    },
  );

  it("tempers just one copy and consumes the stop once", () => {
    const run = firstBargain();
    const forge = run.availableNodes[0];
    expect(run.visit(forge, "temper", 0)).toBe(true);
    expect(run.deck[0].value).toBe(11);
    expect(run.deck[1].value).toBe(6);
    expect(getCard("strike_1")!.value).toBe(6);
    expect(run.visit(forge, "temper", 1)).toBe(false);
    expect(run.playerHp).toBe(23);
    expect(run.availableNodes.map((n) => n.name)).toEqual(["Choir Stalls"]);
  });

  it("prevents a free card, double upgrade, or lethal cost", () => {
    const run = firstBargain();
    const forge = run.availableNodes[0];
    expect(run.visit(forge, "lighten", 0)).toBe(false);
    run.deck[0] = temper(run.deck[0]);
    expect(run.visit(forge, "temper", 0)).toBe(false);
    run.playerHp = 2;
    expect(run.visit(forge, "temper", 2)).toBe(false);
    expect(run.visit(forge, "rest")).toBe(true);
    expect(run.playerHp).toBe(7);
  });

  it("can instead change the combo cost of one card", () => {
    const run = firstBargain();
    expect(run.visit(run.availableNodes[0], "lighten", 2)).toBe(true);
    expect(run.deck[2]).toMatchObject({ cost: 1, value: 10, tempered: true });
    expect(run.deck[3].cost).toBe(2);
  });

  it("bars unreachable bargains, removes a chosen card at the altar and heals", () => {
    const run = firstBargain();
    run.playerHp = 9;
    expect(
      run.visit(
        run.nodes.find((n) => n.kind === "well")!,
        "drink",
      ),
    ).toBe(false);
    const altar = run.availableNodes[1];
    expect(run.visit(altar, "burn", 99)).toBe(false);
    expect(run.visit(altar, "burn", 6)).toBe(true);
    expect(run.playerHp).toBe(21);
    expect(run.deck).toHaveLength(9);
    expect(run.deck.some((c) => c.kind === "heal")).toBe(false);
  });

  it("drinking costs permanent capacity even after subsequent healing", () => {
    const run = firstBargain(1);
    run.playerHp = 1;
    expect(run.visit(run.availableNodes[1], "drink")).toBe(true);
    expect(run.playerHp).toBe(23);
    run.heal(99);
    expect(run.playerHp).toBe(23);
  });
});

describe("Creature intents", () => {
  function spawn({ name, hp, damage, tactic }: EnemyTemplate) {
    return new EnemyState(name, hp, damage, tactic);
  }

  it("the cantor mends only living allies, then attacks", () => {
    const cantor = spawn(Cantor);
    const guard = new EnemyState("Guard", 25, 4);
    const dead = new EnemyState("Skull", 1, 1);
    const group = new EnemyGroup([cantor, guard, dead]);
    guard.takeDamage(9);
    dead.takeDamage(1);
    group.computeIntents();
    expect(cantor.intent).toEqual({ kind: "heal", amount: 6 });
    group.mend(6);
    expect([cantor.hp, guard.hp, dead.hp]).toEqual([22, 22, 0]);
    group.computeIntents(false, 1, 2);
    expect(cantor.intent).toEqual({ kind: "attack", damage: 7 });
  });

  it("the imp volleys, the gargoyle charges, and the wounded golem rages", () => {
    const imp = spawn(Imp);
    const gargoyle = spawn(Gargoyle);
    const golem = spawn(Golem);
    golem.takeDamage(24);
    new EnemyGroup([imp, gargoyle, golem]).computeIntents(false, 0, 2);
    expect(imp.intent).toEqual({ kind: "attack", damage: 10 });
    expect(gargoyle.intent).toEqual({ kind: "attack", damage: 18 });
    expect(golem.intent).toEqual({ kind: "attack", damage: 15 });
  });
});
