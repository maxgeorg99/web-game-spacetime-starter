import Phaser from "phaser";
import type { Card } from "../cards/Card";
import { effectLabel } from "../cards/forge";

export const CARD_WIDTH = 136;
export const CARD_HEIGHT = 178;

export function cardFace(
  scene: Phaser.Scene,
  x: number,
  y: number,
  card: Card,
  combo = false,
) {
  const bg = scene.add
    .image(0, 0, "card-blank")
    .setDisplaySize(CARD_WIDTH, CARD_HEIGHT);
  const drop = scene.add.image(-49, -65, "health-cost").setDisplaySize(34, 46);
  // The drop has extra transparent space on its left and a shadow below.
  const cost = scene.add
    .text(drop.x + 2, drop.y + 3, String(card.cost), {
      fontFamily: "Arial, sans-serif",
      fontStyle: "bold",
      fontSize: "23px",
      resolution: 2,
      color: "#ffffff",
      stroke: "#440000",
      strokeThickness: 2,
    })
    .setOrigin(0.5);
  const name = scene.add
    .text(16, -60, card.name, {
      fontFamily: "Georgia, serif",
      fontSize: "16px",
      fontStyle: "bold",
      align: "center",
      color: card.tempered ? "#9a1e2d" : "#361820",
      wordWrap: { width: 89 },
    })
    .setOrigin(0.5);
  name.setScale(Math.min(1, 89 / name.width, 44 / name.height));
  const art = scene.add.image(0, 5, card.art).setDisplaySize(69, 69);
  const value = scene.add
    .text(0, 63, effectLabel(card, combo), {
      fontFamily: "Georgia, serif",
      fontSize: "17px",
      fontStyle: "bold",
      color: combo ? "#ffd864" : "#461922",
    })
    .setOrigin(0.5);
  if (combo) value.setBackgroundColor("#651c16").setPadding(6, 3);
  const face = scene.add.container(x, y, [bg, drop, cost, name, art, value]);
  return face.setSize(CARD_WIDTH, CARD_HEIGHT);
}
