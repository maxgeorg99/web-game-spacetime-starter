import Phaser from "phaser";
import { RunState } from "../state/RunState";
import { getAudioManager } from "../audio/AudioManager";
import { getHighestUnlockedAscension } from "../state/AscensionState";
import { registerAnimations } from "../cards/AnimationFactory";
import { button, divider, gold, label, valley } from "../ui/PathArt";

export class TitleScene extends Phaser.Scene {
  constructor() {
    super("TitleScene");
  }

  create(): void {
    valley(this);
    registerAnimations(this.anims, this.registry.get("assets").spritesheets);
    this.add
      .sprite(640, 155, "char-demon-idle")
      .setScale(2.65)
      .play("char-demon-idle");
    label(this, 640, 357, "PAY IN BLOOD", 86, gold)
      .setStroke("#220914", 9)
      .setShadow(0, 6, "#580f1a", 0, true, true);
    divider(this, 417, 290);
    label(this, 640, 452, "Everything has a cost", 26).setFontStyle("italic");
    let ascension = 0;
    button(
      this,
      640,
      534,
      290,
      "Begin conquest",
      () => {
        this.registry.set("runState", new RunState(ascension));
        this.scene.start("MapScene");
      },
      true,
    );
    button(this, 640, 598, 230, "How to play", () =>
      this.scene.start("TutorialScene"),
    );
    const max = getHighestUnlockedAscension();
    if (max > 0) {
      const mode = label(this, 640, 660, "Normal", 20, gold);
      for (const direction of [-1, 1]) {
        label(this, 640 + direction * 95, 660, direction > 0 ? "›" : "‹", 34)
          .setInteractive({ useHandCursor: true })
          .on("pointerdown", () => {
            ascension = Phaser.Math.Clamp(ascension + direction, 0, max);
            mode.setText(ascension ? `Ascension ${ascension}` : "Normal");
          });
      }
    }
    getAudioManager(this).transitionTo("title");
  }
}
