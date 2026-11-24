/** Two front edges of the original -2..2 island: 6 + 5 cells, corner counted once. */
export const recruitmentEdge = [
  ...Array.from({ length: 6 }, (_, index) => ({ x: index - 2, y: 3 })),
  ...Array.from({ length: 5 }, (_, index) => ({ x: 3, y: 2 - index })),
];
