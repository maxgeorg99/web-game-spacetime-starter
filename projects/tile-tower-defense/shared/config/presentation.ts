/** UI assets are data too: previews and controls should not hard-code content-specific paths. */
export const uiIcons = {
  gold: 'icons/gold',
  blunt: 'icons/blunt',
  pierce: 'icons/pierce',
  divine: 'icons/divine',
  magic: 'icons/magic',
  armor: 'icons/armor',
  agility: 'icons/agility',
  mystical: 'icons/mystical',
  speed: 'icons/speed',
  cooldown: 'icons/cooldown',
  'keep-damage': 'keep',

  meat: 'icons/meat',
  health: 'icons/health',
  damage: 'icons/damage',
  range: 'icons/range',
  upgrade: 'icons/upgrade',
  defense: 'icons/defense',
} as const;

/** All four 128×256 watchtower images end at pixel 230, before bottom padding. */
export const watchtowerGroundY = 230 / 256;

/** A fallen island has a shared ash palette across biomes. */
export const ruinedIsland = {
  cliffLeft: 0x494447,
  cliffRight: 0x383639,
  ash: 0x666064,
  road: 0x857a73,
  edge: 0x514b4c,
  stone: 0xa39a90,
  rubble: 0x776a64,
} as const;

/** 96px PNGs; groundY is measured at the opaque footprint, ignoring transparent padding. */
export const landmarkArt: Record<string, { width: number; groundY: number }> = {
  'tiles/grove': { width: 84, groundY: 80 / 96 },
  'tiles/quarry': { width: 76, groundY: 80 / 96 },
  'tiles/orchard': { width: 76, groundY: 85 / 96 },
  'tiles/watchpost': { width: 76, groundY: 81 / 96 },
  'tiles/shrine': { width: 76, groundY: 86 / 96 },
  'tiles/relic': { width: 76, groundY: 85 / 96 },
  'tiles/windmill': { width: 76, groundY: 88 / 96 },
};

/** Statistics reuse the same visual meanings as combat and resource controls. */
export const statisticsIcons = {
  waves: 'defense',
  duration: 'cooldown',
  damage: 'damage',
  kills: 'pierce',
  leaks: 'speed',
  keepLost: 'keep-damage',
  tower: 'defense',
  invested: 'gold',
  efficiency: 'damage',
  buildGold: 'defense',
  upgradeGold: 'upgrade',
  goldEarned: 'gold',
  meatEarned: 'meat',
  upgradeShare: 'upgrade',
  sent: 'pierce',
  raidDamage: 'keep-damage',
  meatSpent: 'meat',
} as const satisfies Record<string, keyof typeof uiIcons>;

export const oceanScenery = { bubbleCount: 16 } as const;

/** Idle sprites and badges for the fixed recruitment edges. */
export const stagingPresentation = {
  unitSize: 88,
  groundOffset: 9,
  idleFramesPerSecond: 6,
} as const;

/** The three parked ships become the departing fleet; offsets are screen-space pixels. */
export const airshipPresentation = {
  size: 96,
  berthSpacing: 108,
  berthOffsetY: 45,
  takeoffMilliseconds: 800,
  takeoffLift: 28,
  cruiseLift: 70,
  opposingSeparation: 250,
  returnMilliseconds: 1800,
} as const;

/** Presentation milliseconds stay readable even when combat is accelerated. */
export const recruitEffectPresentation = {
  shield: { width: 36, height: 5, color: 0x63baff, highlight: 0xb5e5ff, background: 0x193b59 },
  heal: { size: 112, milliseconds: 1100, castMilliseconds: 900, color: 0x84f4a5 },
  intercept: { arrowWidth: 36, flightMilliseconds: 280, flashMilliseconds: 650, color: 0xffe7a0 },
} as const;
