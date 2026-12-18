import Phaser from "phaser";
import { ALL_CARDS } from "../cards/cards";
import { temper } from "../cards/forge";
import { RunState, SKIP_HEAL, SPOILS_HEAL } from "../state/RunState";
import { getAudioManager } from "../audio/AudioManager";
import { cardFace } from "../ui/CardFace";
import { button, divider, gold, label, rose, valley } from "../ui/PathArt";

export class RewardScene extends Phaser.Scene {
  constructor() {
    super("RewardScene");
  }

  create(): void {
    const run: RunState = this.registry.get("runState");
    const elite = run.currentNode?.kind === "elite";
    const audio = getAudioManager(this);
    audio.transitionTo("ambient");
    audio.playSfx(this, "sfx-ui-reward");
    valley(this, 0.64);
    label(this, 640, 78, run.currentNode!.name + " falls", 42, gold);
    divider(this, 130, 410);
    label(
      this,
      640,
      175,
      `Take one ${elite ? "tempered " : ""}card and heal ${SPOILS_HEAL} HP, or leave the spoils to heal ${SKIP_HEAL} HP.`,
      23,
    );
    label(
      this,
      640,
      225,
      `${run.playerHp} / ${run.playerMaxHp} HP    ·    ${run.deck.length} cards`,
      21,
      rose,
    );
    const finish = (heal: number) => {
      this.input.enabled = false;
      run.heal(heal);
      audio.playSfx(this, "sfx-ui-booster");
      this.scene.start("MapScene", {});
    };
    this.input.enabled = true;
    const pool = Phaser.Utils.Array.Shuffle([...ALL_CARDS]);
    for (const [i, base] of pool.slice(0, 3).entries()) {
      const card = elite ? temper(base) : base;
      const face = cardFace(this, 640 + (i - 1) * 264, 411, card).setScale(
        1.46,
      );
      face.setInteractive({ useHandCursor: true });
      face.on("pointerover", () => face.setY(399));
      face.on("pointerout", () => face.setY(411));
      face.on("pointerdown", () => {
        run.deck.push(card);
        finish(SPOILS_HEAL);
      });
    }
    button(this, 640, 621, 323, `Leave spoils   +${SKIP_HEAL} HP`, () =>
      finish(SKIP_HEAL),
    );
  }
}
