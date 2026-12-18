import Phaser from "phaser";
import { Card } from "../cards/Card";
import { CARD_HEIGHT, CARD_WIDTH, cardFace } from "./CardFace";

export class HandUI {
  private faces: Phaser.GameObjects.Container[] = [];
  lastPlayedPosition = { x: 0, y: 0 };

  constructor(
    private scene: Phaser.Scene,
    private onPlayCard: (card: Card) => void,
  ) {}

  show(
    cards: Card[],
    canAfford: boolean[],
    comboNextCost: number | null = null,
  ): void {
    this.clear();
    const { width, height } = this.scene.scale;
    const step = Math.min(CARD_WIDTH + 8, 820 / cards.length);
    const y = height - CARD_HEIGHT / 2 - 12;
    this.faces = cards.map((card, i) => {
      const x = width / 2 + (i - (cards.length - 1) / 2) * step;
      const face = cardFace(
        this.scene,
        x,
        y,
        card,
        card.cost === comboNextCost,
      );
      face.setDepth(20).setInteractive({ useHandCursor: canAfford[i] });
      face.on("pointerover", () => face.setY(y - 20).setDepth(21));
      face.on("pointerout", () => face.setY(y).setDepth(20));
      if (!canAfford[i]) face.setAlpha(0.52);
      else
        face.on("pointerdown", () => {
          this.lastPlayedPosition = { x, y };
          this.onPlayCard(card);
        });
      return face;
    });
  }

  clear(): void {
    this.faces.forEach((face) => face.destroy());
    this.faces = [];
  }
}
