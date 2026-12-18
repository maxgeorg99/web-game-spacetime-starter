import Phaser from "phaser";
import { getAudioManager } from "../audio/AudioManager";
import { temper } from "../cards/forge";
import {
  ALTAR_HEAL,
  FORGE_COST,
  Offering,
  REST_HEAL,
  RunState,
  WELL_COST,
} from "../state/RunState";
import { button, divider, gold, label, rose, valley } from "../ui/PathArt";
import { showDialogue } from "../ui/EncounterDialogue";
import { cardFace } from "../ui/CardFace";

export class DeckScene extends Phaser.Scene {
  constructor() {
    super("DeckScene");
  }

  create(data: { nodeId?: string; inspect?: string }): void {
    const run: RunState = this.registry.get("runState");
    const node = run.availableNodes.find((n) => n.id === data.nodeId);
    const forge = node?.kind === "forge";
    const altar = node?.kind === "altar";
    const well = node?.kind === "well";
    const canPay = run.playerHp > FORGE_COST;
    valley(this, 0.79);
    label(this, 640, 43, node?.name ?? "Your deck", 38, gold);
    label(this, 55, 43, `${run.playerHp} / ${run.playerMaxHp} HP`, 23, rose, 0);
    button(this, 1135, 43, 175, "Back to map", () =>
      this.scene.start("MapScene", { inspect: node?.id ?? data.inspect }),
    );
    divider(this, 85);
    if (node) showDialogue(this, node.dialogue);
    label(
      this,
      640,
      node ? 183 : 119,
      forge
        ? canPay
          ? `Choose a card to reforge for ${FORGE_COST} HP. Each copy can change once.`
          : "Too little blood to reforge. Rest to regain strength."
        : altar
          ? `Choose a card to surrender forever. Its ashes restore ${ALTAR_HEAL} HP.`
          : well
            ? `Drink to refill your blood. Your maximum falls to ${run.playerMaxHp - WELL_COST} HP for this run.`
            : `${run.deck.length} cards    ·    + stronger effect    ·    − lower cost`,
      21,
    );

    const visit = (action: Offering, index?: number) => {
      if (!node || !run.visit(node, action, index)) return;
      getAudioManager(this).playSfx(this, "sfx-ui-level-up");
      this.scene.start("MapScene", {});
    };
    if (node)
      button(this, 1050, 637, 260, `Rest   +${REST_HEAL} HP`, () =>
        visit("rest"),
      );
    if (well)
      button(
        this,
        530,
        637,
        360,
        `Drink   −${WELL_COST} max HP`,
        () => visit("drink"),
        true,
      );

    const ring = this.add.graphics();
    let options: Phaser.GameObjects.Container[] = [];
    run.deck.forEach((card, index) => {
      const count = Math.min(7, run.deck.length - 7 * Math.floor(index / 7));
      const x = 640 + ((index % 7) - (count - 1) / 2) * 157;
      const y = node ? (index < 7 ? 292 : 469) : index < 7 ? 246 : 450;
      const face = cardFace(this, x, y, card);
      if (node) face.setScale(0.9);
      if (!altar && !forge) return;
      if (forge && (!canPay || card.tempered)) {
        face.setAlpha(0.55);
        return;
      }
      face.setInteractive({ useHandCursor: true }).on("pointerdown", () => {
        ring
          .clear()
          .lineStyle(3, 0xf6bf65)
          .strokeRoundedRect(x - 65, y - 84, 130, 168, 10);
        options.forEach((o) => o.destroy());
        if (altar) {
          options = [
            button(
              this,
              510,
              637,
              465,
              `Burn ${card.name}   +${ALTAR_HEAL} HP`,
              () => visit("burn", index),
              true,
            ),
          ];
          return;
        }
        options = [
          button(
            this,
            285,
            637,
            365,
            `Strengthen    ${card.value} → ${temper(card).value}`,
            () => visit("temper", index),
            true,
          ),
        ];
        if (card.cost > 1)
          options.push(
            button(
              this,
              680,
              637,
              330,
              `Lower cost    ${card.cost} → ${card.cost - 1} HP`,
              () => visit("lighten", index),
              true,
            ),
          );
      });
    });
    divider(this, 573);
    if (!node)
      label(
        this,
        640,
        629,
        "Play a card costing exactly 1 HP more than the last to double its effect.",
        22,
      );
  }
}
