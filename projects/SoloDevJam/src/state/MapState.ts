import {
  Imp,
  Bat,
  Cantor,
  Golem,
  Gargoyle,
  pickBossEncounter,
  pickCombatEncounter,
  pickEliteEncounter,
  type Encounter,
} from "../data/enemies";

export type NodeKind = "combat" | "elite" | "boss" | "forge" | "altar" | "well";

export interface Dialogue {
  speaker: string;
  opening: string;
  reply: string;
}

export interface MapNode {
  id: string;
  kind: NodeKind;
  name: string;
  dialogue: Dialogue;
  tier: number;
  connections: string[];
  cleared: boolean;
  encounterTemplates: Encounter;
}

export function generateMap(moreElites = false): MapNode[] {
  const nodes: MapNode[] = [];
  function stop(
    tier: number,
    kind: NodeKind,
    name: string,
    [opening, reply, speaker]: [string, string, string?],
    encounterTemplates: Encounter = [],
  ) {
    const index = nodes.filter((n) => n.tier === tier).length;
    nodes.push({
      id: `t${tier}_${index}`,
      kind,
      tier,
      name,
      dialogue: {
        opening,
        reply,
        speaker: speaker ?? encounterTemplates[0].name,
      },
      encounterTemplates,
      cleared: false,
      connections: [],
    });
  }

  stop(
    1,
    "combat",
    "Tollgate",
    ["One drop to pass, Your Majesty.", "I paid with my heart."],
    [Imp],
  );
  stop(
    2,
    moreElites ? "elite" : "combat",
    "Bone Orchard",
    ["We buried you under this tree.", "Just the part that could die."],
    moreElites ? pickEliteEncounter() : pickCombatEncounter(true),
  );
  stop(
    2,
    "elite",
    "The Block",
    ["I’ve guarded this gate for nine kings.", "I was all nine."],
    [Golem],
  );

  stop(3, "forge", "Vein Forge", [
    "Still wearing that crown I made?",
    "Still picking thorns out of my skull.",
    "The smith",
  ]);
  stop(3, "altar", "Mouth of Ash", [
    "Feed me a memory.",
    "Take the day they crowned me.",
    "The mouth",
  ]);
  stop(3, "well", "Widow’s Well", [
    "That’s our blood in the well.",
    "I thought the tithe had ended.",
    "A widow",
  ]);

  stop(
    4,
    "combat",
    "Choir Stalls",
    ["Hear the beat beneath our hymn?", "I know that heart."],
    [Cantor, Bat],
  );
  stop(
    4,
    "elite",
    "Gallows Mile",
    ["I watched them cut your heart out.", "Then you saw where they took it."],
    [Gargoyle],
  );

  stop(
    5,
    "combat",
    "Red Steps",
    ["Each step cost a village.", "How many did I climb?"],
    pickCombatEncounter(),
  );
  stop(
    5,
    "elite",
    "Crown Guard",
    ["Your orders. No one gets through.", "For once, disobey me."],
    pickEliteEncounter(),
  );
  stop(
    5,
    moreElites ? "elite" : "combat",
    "The Mint",
    ["Every coin bears your face.", "Whose blood did you cast them in?"],
    moreElites ? [Golem, Cantor] : [Imp, Cantor],
  );
  stop(6, "forge", "Last Anvil", [
    "I can melt the crown down.",
    "Make me a key.",
    "The smith",
  ]);
  stop(6, "altar", "The Confessor", [
    "Do you remember our name?",
    "I remember who took it.",
    "Your younger self",
  ]);

  const boss = pickBossEncounter();
  const lastWords: Record<string, [string, string]> = {
    cerberus: ["Three mouths. One heart.", "Find your own."],
    dragon: ["It beats beneath my hoard.", "Keep the gold. Give me my heart."],
    "boss-agna-1": [
      "Your heart has kept my fires lit.",
      "Then dress warmly, Agna.",
    ],
    "boss-finalboss-1": [
      "A heart for a crown. We had a deal.",
      "Take back the crown.",
    ],
  };
  stop(7, "boss", "Dark Throne", lastWords[boss[0].spriteKey], boss);

  // A fork into three lanes and back. Only the middle lane can cross the valley.
  for (const node of nodes) {
    const row = nodes.filter((n) => n.tier === node.tier);
    const next = nodes.filter((n) => n.tier === node.tier + 1);
    const i = row.indexOf(node);
    node.connections = next
      .filter(
        (_, j) =>
          row.length === 1 ||
          next.length === 1 ||
          (row.length === 2 ? j === i || j === i + 1 : i === j || i === j + 1),
      )
      .map((n) => n.id);
  }
  return nodes;
}
