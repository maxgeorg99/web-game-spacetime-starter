import Phaser from "phaser";
import type { Dialogue } from "../state/MapState";
import { gold, label, rose } from "./PathArt";

// Both lines stay readable together. The exchange never takes input or delays a turn.
export function showDialogue(
  scene: Phaser.Scene,
  dialogue: Dialogue,
  combat?: { playerX: number; enemyX: number },
) {
  function line(x: number, speaker: string, words: string, reply: boolean) {
    const name = label(scene, 0, -17, speaker, 17, reply ? gold : rose);
    const speech = label(scene, 0, 9, words, 22).setFontStyle("italic");
    const half = Math.max(speech.width / 2 + 23, name.width / 2 + 25);
    const border = reply ? 0xd79c56 : 0xb44e5f;
    const plate = scene.add.graphics();
    plate
      .fillStyle(0x140b16, 0.96)
      .fillRoundedRect(-half, -32, half * 2, 64, 10);
    plate.lineStyle(2, border).strokeRoundedRect(-half, -32, half * 2, 64, 10);
    // Keep long replies on-screen with the pointer over the speaker.
    const center = Phaser.Math.Clamp(x, half + 16, scene.scale.width - half - 16);
    const tip = x - center;
    if (combat) plate.fillStyle(border).fillTriangle(tip - 8, 32, tip + 8, 32, tip, 42);
    const bubble = scene.add
      .container(center, combat ? 101 : 129, [plate, name, speech])
      .setDepth(15)
      .setAlpha(0);
    scene.tweens.add({
      targets: bubble,
      alpha: 1,
      y: "-=6",
      delay: reply ? 1050 : 0,
      duration: 200,
      ease: "Sine.Out",
    });
    return bubble;
  }
  const first = line(combat?.enemyX ?? 345, dialogue.speaker, dialogue.opening, false);
  const second = line(combat?.playerX ?? 935, "Overlord", dialogue.reply, true);
  if (combat) {
    scene.tweens.add({
      targets: [first, second],
      alpha: { from: 1, to: 0 },
      delay: 6000,
      duration: 400,
      onComplete: () => {
        first.destroy();
        second.destroy();
      },
    });
  }
}
