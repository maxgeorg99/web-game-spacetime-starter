import Phaser from "phaser";
import { Card } from "../cards/Card";
import { CARD_HEIGHT, CARD_WIDTH, cardFace } from "../ui/CardFace";

// ─── colour palette (matches CombatScene / MapScene) ────────────────────────
const C = {
  bg0: 0x0d0705,
  bg1: 0x1a0c08,
  bg2: 0x221008,
  border: 0x3d1a10,
  borderFaint: 0x2a1208,
  gold: 0xc9a84c,
  blood: 0xc0392b,
  bloodDark: 0x7b1a12,
  textBright: 0xf0d8c0,
  textMid: 0xc4a882,
  textDim: 0xa08060,
  textFaint: 0x6a4030,
  white: 0xffffff,
  black: 0x000000,
  comboGlow: 0xf0c040,
} as const;

// ─── Example card shown in the annotation diagram ───────────────────────────
const EXAMPLE_CARD: Card = {
  id: "power_strike",
  name: "Power Strike",
  cost: 3,
  kind: "attack",
  value: 16,
  art: "power-strike",
  targeting: "single",
};

// ─── Section content ─────────────────────────────────────────────────────────
interface Rule {
  title: string;
  body: string;
}

const CORE_RULES: Rule[] = [
  {
    title: "The Painful Path",
    body: "Scout any stop. Gold roads show where you can go next. Win a card or leave it to heal more. Elite foes offer stronger cards.",
  },
  {
    title: "Blood bargains",
    body: "At a forge, strengthen one card or lower its cost. Altars consume a card to heal you. The well takes max HP. Rest instead to keep your deck and heal 5 HP.",
  },
  {
    title: "Playing Cards",
    body: "Click a card in your hand to select it. Attack cards let you pick a target — click an enemy highlighted with a yellow ring. Heal and block cards take effect immediately.",
  },
  {
    title: "HP is your currency",
    body: "Cards cost Health Points, not mana. Play a cost-3 card and you lose 3 HP — before the enemy even swings.",
  },
  {
    title: "Attack to survive",
    body: "Kill enemies before they kill you. Letting them attack drains you too — aggression is often safer than holding back.",
  },
  {
    title: "Healing & Blocking",
    body: "Heal cards restore HP but do nothing to the enemy — every heal is a turn not spent dealing damage. Block shields expire at the start of YOUR next turn, so stack block before a heavy hit.",
  },
  {
    title: "Draw Cards & Burn",
    body: "Burn damages foes before they act each turn. Draw adds cards to your hand immediately.",
  },
  {
    title: "Build a Combo",
    body: "When a card costs exactly 1 HP more than the previous card this turn, its effect doubles.",
  },
];

const ASCENSION_RULES: Rule[] = [
  {
    title: "Ascension 1 — Deadlier Foes",
    body: "All enemies deal +1 damage. Unlocked after defeating the boss on Normal.",
  },
  {
    title: "Ascension 2 — Weakened Vitality",
    body: "Start each run with −5 max HP. Unlocked after defeating the boss on Ascension 1.",
  },
  {
    title: "Ascension 3 — Elite Onslaught",
    body: "More elite fights appear on the map. Unlocked after defeating the boss on Ascension 2.",
  },
];

// ─── TutorialScene ───────────────────────────────────────────────────────────

export class TutorialScene extends Phaser.Scene {
  private scrollY = 0;
  private maxScroll = 0;
  private content!: Phaser.GameObjects.Container;
  private isDragging = false;
  private dragStartY = 0;

  constructor() {
    super("TutorialScene");
  }

  // ── create ─────────────────────────────────────────────────────────────────
  create(): void {
    const { width, height } = this.scale;

    this.scrollY = 0;

    // Full-screen dark background
    this.add.rectangle(width / 2, height / 2, width, height, C.bg0).setDepth(0);

    // Subtle radial vignette
    const vign = this.add.graphics().setDepth(1);
    vign.fillGradientStyle(C.bg0, C.bg0, C.bg1, C.bg1, 0, 0, 1, 1);
    vign.fillRect(0, 0, width, height);

    // ── fixed header ────────────────────────────────────────────────────────
    const headerBar = this.add.graphics().setDepth(15);
    headerBar.fillStyle(C.bg0, 1);
    headerBar.fillRect(0, 0, width, 60);
    headerBar.lineStyle(1, C.border, 1);
    headerBar.lineBetween(60, 59, width - 60, 59);

    this.add
      .text(width / 2, 30, "How to Play", {
        fontFamily:
          "'Palatino Linotype', Palatino, 'Book Antiqua', Georgia, serif",
        fontSize: "28px",
        color: "#c9a84c",
        stroke: "#000000",
        strokeThickness: 4,
      })
      .setOrigin(0.5)
      .setDepth(16);

    // ── scrollable content container ────────────────────────────────────────
    this.content = this.add.container(0, 0).setDepth(5);

    let y = 76; // running cursor; advances after every element
    const PAD_L = 52;
    const INNER_W = width - PAD_L - 52;

    // ── Section: Core rules ──────────────────────────────────────────────────
    y = this.addSectionHeader("The Core Rules", width, y);

    for (const rule of CORE_RULES) {
      y = this.addRuleBlock(PAD_L, y, INNER_W, rule);
    }

    y += 16;

    // ── Section: Reading a card ──────────────────────────────────────────────
    y = this.addSectionHeader("Reading a Card", width, y);
    y += 8;

    y = this.addAnnotatedCard(width, y, EXAMPLE_CARD);

    y += 16;

    // ── Section: Ascension ────────────────────────────────────────────────────
    y = this.addSectionHeader("Ascension", width, y);
    for (const rule of ASCENSION_RULES) {
      y = this.addRuleBlock(PAD_L, y, INNER_W, rule);
    }

    y += 32; // breathing room above footer

    // The opaque fixed header and footer clip scrolled content in WebGL.
    const maskBottom = height - 48;

    // Compute max scroll so bottom content is reachable
    this.maxScroll = Math.max(0, y - maskBottom + 48);

    // Scroll indicator (only visible when scrollable)
    if (this.maxScroll > 0) {
      this.add
        .text(width - 60, 18, "Scroll \u25bc", {
          fontFamily: "'Palatino Linotype', Palatino, Georgia, serif",
          fontSize: "13px",
          color: "#6a4030",
          stroke: "#000000",
          strokeThickness: 2,
        })
        .setOrigin(0.5)
        .setDepth(20);
    }

    // ── fixed footer bar ────────────────────────────────────────────────────
    const footerBar = this.add.graphics().setDepth(15);
    footerBar.fillStyle(C.bg0, 1);
    footerBar.fillRect(0, height - 48, width, 48);
    footerBar.lineStyle(1, C.border, 1);
    footerBar.lineBetween(60, height - 48, width - 60, height - 48);

    const backBtn = this.add
      .text(width / 2, height - 24, "[ Back ]", {
        fontFamily: "'Palatino Linotype', Palatino, Georgia, serif",
        fontSize: "20px",
        color: "#888888",
        stroke: "#000000",
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setDepth(20)
      .setInteractive({ useHandCursor: true });

    backBtn.on("pointerover", () => backBtn.setColor("#c9a84c"));
    backBtn.on("pointerout", () => backBtn.setColor("#888888"));
    backBtn.on("pointerdown", () => this.scene.start("TitleScene"));

    // ── scroll input ─────────────────────────────────────────────────────────
    this.input.on(
      "wheel",
      (_p: unknown, _g: unknown, _dx: number, deltaY: number) => {
        this.applyScroll(deltaY * 0.6);
      },
    );

    this.input.on("pointerdown", (p: Phaser.Input.Pointer) => {
      this.isDragging = true;
      this.dragStartY = p.y;
    });
    this.input.on("pointermove", (p: Phaser.Input.Pointer) => {
      if (!this.isDragging) return;
      const dy = p.y - this.dragStartY;
      this.dragStartY = p.y;
      this.applyScroll(-dy);
    });
    this.input.on("pointerup", () => {
      this.isDragging = false;
    });
  }

  // ── helpers ────────────────────────────────────────────────────────────────

  private applyScroll(delta: number): void {
    this.scrollY = Phaser.Math.Clamp(this.scrollY + delta, 0, this.maxScroll);
    this.content.y = -this.scrollY;
  }

  /** Gold separator + section title.  Returns new y. */
  private addSectionHeader(label: string, width: number, y: number): number {
    // divider line left
    const gfx = this.add.graphics();
    gfx.lineStyle(1, C.borderFaint, 1);
    gfx.lineBetween(52, y + 10, width / 2 - 80, y + 10);
    // divider line right
    gfx.lineBetween(width / 2 + 80, y + 10, width - 52, y + 10);
    this.content.add(gfx);

    const txt = this.add
      .text(width / 2, y, label, {
        fontFamily: "'Palatino Linotype', Palatino, Georgia, serif",
        fontSize: "21px",
        color: "#c9a84c",
        stroke: "#000000",
        strokeThickness: 4,
      })
      .setOrigin(0.5, 0);
    this.content.add(txt);

    return y + 30;
  }

  /** Rule block: title + body text in a subtle bordered box.  Returns new y. */
  private addRuleBlock(x: number, y: number, w: number, rule: Rule): number {
    const bodyObj = this.add.text(x + 14, y + 36, rule.body, {
      fontFamily: "'Palatino Linotype', Palatino, Georgia, serif",
      fontSize: "16px",
      color: "#c4a882",
      wordWrap: { width: w - 28 },
      lineSpacing: 3,
    });
    const bodyH = bodyObj.height;

    const boxH = bodyH + 50;
    const bg = this.add.graphics();
    bg.fillStyle(C.bg1, 1);
    bg.fillRoundedRect(x, y, w, boxH, 6);
    bg.lineStyle(1, C.border, 0.6);
    bg.strokeRoundedRect(x, y, w, boxH, 6);
    // blood left accent
    bg.fillStyle(C.blood, 1);
    bg.fillRect(x, y + 8, 3, boxH - 16);

    this.content.add(bg);

    const titleObj = this.add.text(x + 14, y + 10, rule.title, {
      fontFamily: "'Palatino Linotype', Palatino, Georgia, serif",
      fontSize: "17px",
      color: "#e8c9a0",
      stroke: "#000000",
      strokeThickness: 2,
    });
    this.content.add(titleObj);
    this.content.add(bodyObj);

    return y + boxH + 10;
  }

  // ── Annotated card diagram (centered card, arrows to labels) ─────────────────
  private addAnnotatedCard(sceneW: number, y: number, card: Card): number {
    const CW = CARD_WIDTH;
    const CH = CARD_HEIGHT;
    const CX = sceneW / 2;
    const CY = y + CH / 2 + 8;

    this.content.add(cardFace(this, CX, CY, card));

    // ── arrows from card out to labels ──────────────────────────────────────
    const CARD_LEFT = CX - CW / 2;
    const CARD_RIGHT = CX + CW / 2;
    const CARD_TOP = CY - CH / 2;
    const CARD_BOTTOM = CY + CH / 2;

    const LABEL_L = CX - CW / 2 - 140; // label column x (left of card)
    const LABEL_R = CX + CW / 2 + 140; // label column x (right of card)
    const LABEL_W = 120;

    const annotations: Array<{
      side: "left" | "right";
      cardAnchorX: number;
      cardAnchorY: number;
      title: string;
      body: string;
      tipColor: number;
    }> = [
      {
        side: "left",
        cardAnchorX: CARD_LEFT + 5,
        cardAnchorY: CARD_TOP + 27,
        title: "HP cost",
        body: "HP spent to play.",
        tipColor: C.blood,
      },
      {
        side: "right",
        cardAnchorX: CARD_RIGHT - 12,
        cardAnchorY: CARD_TOP + 20,
        title: "Card name",
        body: "Identifies the spell.",
        tipColor: C.gold,
      },
      {
        side: "left",
        cardAnchorX: CARD_LEFT + 22,
        cardAnchorY: CY + 5,
        title: "Art",
        body: "Visual icon",
        tipColor: C.textDim,
      },
      {
        side: "right",
        cardAnchorX: CARD_RIGHT - 10,
        cardAnchorY: CARD_BOTTOM - 26,
        title: "Effect",
        body: "DMG, BLOCK, HEAL, DRAW or BURN",
        tipColor: C.gold,
      },
    ];

    const annGfx = this.add.graphics();

    for (const ann of annotations) {
      const labelX = ann.side === "left" ? LABEL_L : LABEL_R;
      const labelDir = ann.side === "left" ? -1 : 1;

      // Line from card anchor → label column
      annGfx.lineStyle(1, ann.tipColor, 0.5);
      annGfx.lineBetween(
        ann.cardAnchorX,
        ann.cardAnchorY,
        labelX,
        ann.cardAnchorY,
      );

      // Arrowhead pointing toward card
      annGfx.fillStyle(ann.tipColor, 0.8);
      annGfx.fillTriangle(
        ann.cardAnchorX,
        ann.cardAnchorY,
        ann.cardAnchorX + 8 * labelDir,
        ann.cardAnchorY - 4,
        ann.cardAnchorX + 8 * labelDir,
        ann.cardAnchorY + 4,
      );

      // Dot at label end
      annGfx.fillStyle(ann.tipColor, 0.9);
      annGfx.fillCircle(labelX, ann.cardAnchorY, 3);

      // Title at label position
      const tx = ann.side === "left" ? labelX - 8 : labelX + 8;
      const titleAlign = ann.side === "left" ? 1 : 0;
      const titleObj = this.add
        .text(tx, ann.cardAnchorY - 10, ann.title, {
          fontFamily: "Georgia, serif",
          fontSize: "15px",
          color: "#c9a84c",
          stroke: "#000",
          strokeThickness: 2,
        })
        .setOrigin(titleAlign, 1);
      this.content.add(titleObj);

      // Body below title
      const bodyObj = this.add
        .text(tx, ann.cardAnchorY + 4, ann.body, {
          fontFamily: "Georgia, serif",
          fontSize: "14px",
          color: "#a08060",
          wordWrap: { width: LABEL_W },
          lineSpacing: 1,
        })
        .setOrigin(titleAlign, 0);
      this.content.add(bodyObj);
    }

    this.content.add(annGfx);

    return y + CH + 24;
  }
}
