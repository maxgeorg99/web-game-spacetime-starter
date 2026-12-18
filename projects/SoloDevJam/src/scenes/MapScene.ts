import Phaser from "phaser";
import { MapNode, NodeKind } from "../state/MapState";
import {
  ALTAR_HEAL,
  FORGE_COST,
  REST_HEAL,
  RunState,
  WELL_COST,
  SKIP_HEAL,
  SPOILS_HEAL,
} from "../state/RunState";
import {
  button,
  divider,
  gold,
  ivory,
  label,
  rose,
  valley,
} from "../ui/PathArt";
import { TACTICS } from "../data/enemies";
import { getAudioManager } from "../audio/AudioManager";

const art = {
  forge: "mega-strike",
  altar: "icon-burn-immolate",
  well: "drain-life",
};
const colors: Record<NodeKind, number> = {
  combat: 0xc3a490,
  elite: 0xf3a351,
  boss: 0xff4c65,
  forge: 0x86cff7,
  altar: 0xef83c7,
  well: 0x83dbc9,
};
const rows = [[0], [286], [202, 370], [135, 286, 437]];

function portrait(node: MapNode) {
  if (node.kind in art) return art[node.kind as keyof typeof art];
  const enemy = node.encounterTemplates[0];
  return enemy.isStatic
    ? enemy.spriteKey
    : enemy.spriteKey === "dragon"
      ? "enemy-dragon-idle"
      : "avatar-" + enemy.spriteKey;
}

function benefit(node: MapNode) {
  switch (node.kind) {
    case "forge":
      return `Pay ${FORGE_COST} HP to strengthen a card or lower its cost.`;
    case "altar":
      return `Remove a card to heal ${ALTAR_HEAL} HP.`;
    case "well":
      return `Lose ${WELL_COST} max HP to refill your blood.`;
    default:
      return node.encounterTemplates.map((t) => t.name).join("  +  ");
  }
}

export class MapScene extends Phaser.Scene {
  constructor() {
    super("MapScene");
  }

  create(data: { inspect?: string }): void {
    const run: RunState = this.registry.get("runState");
    const available = run.availableNodes;
    let selected = run.nodes.find((n) => n.id === data.inspect) ?? available[0];
    valley(this, 0.63);
    label(this, 640, 42, "The Painful Path", 38, gold);
    this.add.image(57, 42, "health-cost").setDisplaySize(27, 38);
    label(this, 85, 42, `${run.playerHp} / ${run.playerMaxHp} HP`, 23, rose, 0);
    button(this, 1138, 42, 190, `Deck  ·  ${run.deck.length}`, () =>
      this.scene.start("DeckScene", { inspect: selected.id }),
    );
    divider(this, 83);

    const points = new Map<string, Phaser.Math.Vector2>();
    for (let tier = 1; tier <= 7; tier++) {
      const row = run.nodes.filter((n) => n.tier === tier);
      row.forEach((node, i) =>
        points.set(
          node.id,
          new Phaser.Math.Vector2(100 + (tier - 1) * 180, rows[row.length][i]),
        ),
      );
    }
    const roads = this.add.graphics();
    for (const from of run.nodes) {
      const p = points.get(from.id)!;
      for (const id of from.connections) {
        const q = points.get(id)!;
        const to = run.nodes.find((n) => n.id === id)!;
        const live = run.currentNode === from && available.includes(to);
        const taken = from.cleared && to.cleared;
        roads.lineStyle(5, 0x0d0512, 0.8).lineBetween(p.x, p.y, q.x, q.y);
        if (taken || live) {
          roads
            .lineStyle(3, live ? 0xffdc86 : 0xba384b)
            .lineBetween(p.x, p.y, q.x, q.y);
        } else {
          const dots = Math.round(p.distance(q) / 11);
          roads.fillStyle(
            0xd19980,
            from.cleared || to.tier <= (run.currentNode?.tier ?? 0)
              ? 0.24
              : 0.7,
          );
          for (let j = 1; j < dots; j++) {
            roads.fillCircle(
              p.x + ((q.x - p.x) * j) / dots,
              p.y + ((q.y - p.y) * j) / dots,
              2,
            );
          }
        }
      }
    }

    const ring = this.add.graphics().lineStyle(2, 0xffde99);
    ring.strokeCircle(0, 0, 49);
    for (const d of [-1, 1])
      ring.fillStyle(0xffde99).fillTriangle(55 * d, 0, 46 * d, -5, 46 * d, 5);
    this.tweens.add({
      targets: ring,
      alpha: 0.52,
      duration: 850,
      yoyo: true,
      repeat: -1,
    });
    for (const node of run.nodes) {
      const { x, y } = points.get(node.id)!;
      const open = available.includes(node);
      const color = colors[node.kind];
      const past = node.tier <= (run.currentNode?.tier ?? 0);
      const radius = node.kind === "boss" ? 43 : 37;
      const seal = this.add.graphics();
      seal.fillStyle(0x100b16).fillCircle(x, y, radius + 3);
      seal
        .lineStyle(open ? 3 : 1, open ? 0xffdb86 : color)
        .strokeCircle(x, y, radius + 3);
      seal.lineStyle(1, color, 0.6).strokeCircle(x, y, radius - 2);
      if (open) seal.fillStyle(0x83232f).fillCircle(x, y, radius - 3);
      const icon = this.add.image(x, y, portrait(node));
      const size =
        node.kind === "boss" ? 72 : node.encounterTemplates.length ? 61 : 48;
      icon.setScale(size / Math.max(icon.width, icon.height));
      if (!open) icon.setAlpha(past ? 0.3 : 0.83);
      if (node.cleared) label(this, x, y, "✓", 40, gold);
      const title = label(
        this,
        x,
        y + 65,
        node.name,
        19,
        open ? gold : past ? "#87676a" : ivory,
      );
      title.setBackgroundColor("#130b16").setPadding(6, 1);
      const hit = this.add
        .zone(x, y + 15, 150, 126)
        .setInteractive({ useHandCursor: true });
      hit.on("pointerover", () =>
        icon.setScale((size + 6) / Math.max(icon.width, icon.height)),
      );
      hit.on("pointerout", () =>
        icon.setScale(size / Math.max(icon.width, icon.height)),
      );
      hit.on("pointerdown", () => inspect(node));
    }
    this.add.rectangle(640, 627, 1280, 186, 0x110b16, 0.97);
    divider(this, 534);
    const heading = label(this, 52, 582, "", 28, gold, 0);
    const encounter = label(this, 52, 630, "", 23, ivory, 0);
    const reward = label(this, 52, 675, "", 19, rose, 0);
    const hint = label(this, 1050, 590, "", 18, gold);
    let enter: Phaser.GameObjects.Container | undefined;
    const inspect = (node: MapNode) => {
      selected = node;
      const point = points.get(node.id)!;
      ring.setPosition(point.x, point.y);
      heading.setText(
        `${node.tier} / 7    ·    ${node.name}    /    ${node.kind.toUpperCase()}`,
      );
      encounter.setText(benefit(node));
      const card = node.kind === "elite" ? "Tempered card" : "Card";
      reward.setText(
        node.kind === "boss"
          ? "Final battle"
          : node.encounterTemplates.length
            ? `${card} and +${SPOILS_HEAL} HP    ·    Skip for +${SKIP_HEAL} HP`
            : `Or rest for +${REST_HEAL} HP`,
      );
      const tactics = node.encounterTemplates.flatMap((t) =>
        t.tactic ? [TACTICS[t.tactic]] : [],
      );
      const open = available.includes(node);
      hint.setText(
        tactics.join("\n") ||
          (node.cleared
            ? "Cleared"
            : open
              ? "Reachable now"
              : "Scout the path"),
      );
      enter?.destroy();
      const fight = node.encounterTemplates.length > 0;
      const caption = open
        ? fight
          ? "Enter battle"
          : "Visit"
        : node.cleared
          ? "Cleared"
          : "Preview only";
      enter = button(
        this,
        1050,
        655,
        245,
        caption,
        () => {
          if (!open) return;
          getAudioManager(this).playSfx(this, "sfx-ui-choose");
          this.scene.start(fight ? "CombatScene" : "DeckScene", {
            nodeId: node.id,
          });
        },
        open,
      );
      if (!open) enter.disableInteractive().setAlpha(0.55);
    };
    inspect(selected);
  }
}
