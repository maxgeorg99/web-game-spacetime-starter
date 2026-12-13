/** Measured movement strips. Top is the union across frames; ground is
 * the first frame's opaque footprint. Uniform scale preserves source proportions.
 * Large enemy sizes are presentation choices, never collision or combat rules.
 */
export interface UnitSpritePresentation {
  frameSize: number;
  topY: number;
  groundY: number;
  scale: number;
}
export const unitSpritePresentation: Record<string, UnitSpritePresentation> = {
  archer: { frameSize: 192, topY: 46 / 192, groundY: 136 / 192, scale: 0.458333 },
  bear: { frameSize: 256, topY: 79 / 256, groundY: 177 / 256, scale: 0.43 },
  berserker: { frameSize: 192, topY: 60 / 192, groundY: 138 / 192, scale: 0.458333 },
  centaur: { frameSize: 192, topY: 69 / 192, groundY: 131 / 192, scale: 0.65 },
  cerberus: { frameSize: 128, topY: 26 / 128, groundY: 97 / 128, scale: 0.82 },
  demon: { frameSize: 192, topY: 57 / 192, groundY: 141 / 192, scale: 0.72 },
  dragon: { frameSize: 144, topY: 36 / 144, groundY: 108 / 144, scale: 0.95 },
  dwarf: { frameSize: 128, topY: 38 / 128, groundY: 89 / 128, scale: 0.6875 },
  gargoyle: { frameSize: 192, topY: 52 / 192, groundY: 132 / 192, scale: 0.58 },
  gnoll: { frameSize: 192, topY: 56 / 192, groundY: 135 / 192, scale: 0.458333 },
  gnome: { frameSize: 192, topY: 57 / 192, groundY: 127 / 192, scale: 0.458333 },
  goblin_lancer: { frameSize: 256, topY: 52 / 256, groundY: 171 / 256, scale: 0.34375 },
  gryphon: { frameSize: 192, topY: 65 / 192, groundY: 127 / 192, scale: 0.85 },
  harpoon_fish: { frameSize: 192, topY: 60 / 192, groundY: 137 / 192, scale: 0.458333 },
  headless_horseman: { frameSize: 192, topY: 52 / 192, groundY: 158 / 192, scale: 0.58 },
  horseman: { frameSize: 320, topY: 67 / 320, groundY: 222 / 320, scale: 0.458333 },
  king: { frameSize: 192, topY: 52 / 192, groundY: 137 / 192, scale: 0.458333 },
  knight: { frameSize: 192, topY: 62 / 192, groundY: 173 / 192, scale: 0.458333 },
  lancer: { frameSize: 320, topY: 54 / 320, groundY: 198 / 320, scale: 0.458333 },
  lizard: { frameSize: 192, topY: 37 / 192, groundY: 152 / 192, scale: 0.458333 },
  lizardman: { frameSize: 196, topY: 75 / 196, groundY: 133 / 196, scale: 0.44898 },
  mage: { frameSize: 128, topY: 36 / 128, groundY: 91 / 128, scale: 0.6875 },
  minotaur: { frameSize: 320, topY: 82 / 320, groundY: 214 / 320, scale: 0.5 },
  monk: { frameSize: 192, topY: 63 / 192, groundY: 134 / 192, scale: 0.458333 },
  ogre: { frameSize: 384, topY: 79 / 384, groundY: 297 / 384, scale: 0.34 },
  paddle_fish: { frameSize: 192, topY: 63 / 192, groundY: 136 / 192, scale: 0.458333 },
  panda: { frameSize: 256, topY: 76 / 256, groundY: 172 / 256, scale: 0.43 },
  pyromancer: { frameSize: 128, topY: 37 / 128, groundY: 99 / 128, scale: 0.6875 },
  satyr_archer: { frameSize: 128, topY: 40 / 128, groundY: 97 / 128, scale: 0.6875 },
  shaman: { frameSize: 192, topY: 46 / 192, groundY: 137 / 192, scale: 0.458333 },
  skeleton_mage: { frameSize: 128, topY: 37 / 128, groundY: 112 / 128, scale: 0.6875 },
  skull: { frameSize: 192, topY: 52 / 192, groundY: 130 / 192, scale: 0.458333 },
  snake: { frameSize: 192, topY: 61 / 192, groundY: 123 / 192, scale: 0.458333 },
  spider: { frameSize: 192, topY: 51 / 192, groundY: 136 / 192, scale: 0.458333 },
  stone_golem: { frameSize: 192, topY: 62 / 192, groundY: 132 / 192, scale: 1.0 },
  swordsman: { frameSize: 320, topY: 93 / 320, groundY: 206 / 320, scale: 0.458333 },
  thief: { frameSize: 192, topY: 52 / 192, groundY: 132 / 192, scale: 0.458333 },
  turtle: { frameSize: 320, topY: 116 / 320, groundY: 208 / 320, scale: 0.5 },
  warrior: { frameSize: 192, topY: 46 / 192, groundY: 137 / 192, scale: 0.458333 },
  werewolf: { frameSize: 196, topY: 62 / 196, groundY: 113 / 196, scale: 0.44898 },
  squire: { frameSize: 192, topY: 48 / 192, groundY: 137 / 192, scale: 0.458333 },
  ranger: { frameSize: 192, topY: 47 / 192, groundY: 136 / 192, scale: 0.458333 },
  guardian: { frameSize: 320, topY: 48 / 320, groundY: 198 / 320, scale: 0.458333 },
  goblin: { frameSize: 192, topY: 51 / 192, groundY: 136 / 192, scale: 0.458333 },
  raider: { frameSize: 192, topY: 61 / 192, groundY: 123 / 192, scale: 0.458333 },
  brute: { frameSize: 320, topY: 116 / 320, groundY: 208 / 320, scale: 0.275 },
  bee: { frameSize: 192, topY: 46 / 192, groundY: 153 / 192, scale: 0.458333 },
  bat: { frameSize: 192, topY: 47 / 192, groundY: 143 / 192, scale: 0.458333 },
  imp: { frameSize: 192, topY: 54 / 192, groundY: 152 / 192, scale: 0.458333 },
  boom_fish: { frameSize: 192, topY: 63 / 192, groundY: 135 / 192, scale: 0.458333 },
  slingshot_gnome: { frameSize: 192, topY: 70 / 192, groundY: 137 / 192, scale: 0.458333 },
  torch_goblin: { frameSize: 192, topY: 65 / 192, groundY: 133 / 192, scale: 0.458333 },
};
