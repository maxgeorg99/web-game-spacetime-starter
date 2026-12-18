import type { Card, CardKind } from "./Card";

const bonus: Record<CardKind, number> = {
  attack: 5,
  heal: 3,
  block: 6,
  burn: 3,
  draw: 1,
};

export function temper(card: Card): Card {
  if (card.tempered) return card;
  const gain = card.targeting === "aoe" ? 3 : bonus[card.kind];
  return {
    ...card,
    tempered: true,
    name: card.name + "+",
    value: card.value + gain,
  };
}

export function effectLabel(card: Card, combo = false): string {
  const kind =
    card.targeting === "aoe"
      ? "DMG ALL"
      : card.kind === "attack"
        ? "DMG"
        : card.kind.toUpperCase();
  return `${kind} ${card.value * (combo ? 2 : 1)}`;
}
