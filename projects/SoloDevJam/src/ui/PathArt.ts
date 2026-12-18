import Phaser from "phaser";

export const gold = "#ffda8b";
export const ivory = "#ffebd4";
export const rose = "#ff8986";

export function label(
  scene: Phaser.Scene,
  x: number,
  y: number,
  value: string,
  size = 20,
  color = ivory,
  origin = 0.5,
) {
  return scene.add
    .text(x, y, value, {
      fontFamily: "Georgia, serif",
      fontSize: size + "px",
      color,
      stroke: "#100813",
      strokeThickness: 3,
      align: origin === 0 ? "left" : "center",
    })
    .setOrigin(origin, 0.5);
}

export function button(
  scene: Phaser.Scene,
  x: number,
  y: number,
  width: number,
  text: string,
  action: () => void,
  primary = false,
) {
  const bg = scene.add.graphics();
  const caption = label(scene, 0, 0, text, 21, primary ? ivory : gold);
  const object = scene.add
    .container(x, y, [bg, caption])
    .setSize(width, 50)
    .setInteractive({ useHandCursor: true });
  const paint = (over: boolean) => {
    const half = width / 2;
    bg.clear().fillStyle(over ? 0x982e36 : primary ? 0x711829 : 0x20121d);
    bg.fillRect(-half, -24, width, 48);
    bg.lineStyle(1, over ? 0xffe6a3 : 0xc89255);
    bg.strokeRect(-half, -24, width, 48).strokeRect(
      -half + 4,
      -20,
      width - 8,
      40,
    );
    for (const sign of [-1, 1]) {
      bg.fillStyle(0xf1ba6d).fillTriangle(
        sign * (half + 5),
        0,
        sign * (half - 5),
        -6,
        sign * (half - 5),
        6,
      );
    }
  };
  paint(false);
  return object
    .on("pointerover", () => paint(true))
    .on("pointerout", () => paint(false))
    .on("pointerdown", action);
}

export function divider(scene: Phaser.Scene, y: number, halfWidth = 580) {
  const g = scene.add.graphics().lineStyle(1, 0xe9aa63, 0.7);
  for (const d of [-1, 1]) {
    g.lineBetween(640 + d * 13, y, 640 + d * halfWidth, y);
    g.fillStyle(0xe9aa63).fillTriangle(640, y - 5, 640, y + 5, 640 + d * 9, y);
  }
}

// Draw once at half resolution for the same hard silhouette edges as the sprites.
function paintValley(c: CanvasRenderingContext2D) {
  const rng = new Phaser.Math.RandomDataGenerator(["the painful path"]);
  const rand = () => rng.frac();
  const sky = c.createLinearGradient(0, 0, 0, 340);
  for (const [at, color] of [
    [0, "#120c20"],
    [0.35, "#692036"],
    [0.6, "#e65236"],
    [1, "#230e25"],
  ] as const)
    sky.addColorStop(at, color);
  c.fillStyle = sky;
  c.fillRect(0, 0, 640, 360);
  const glow = c.createRadialGradient(320, 104, 49, 320, 104, 164);
  glow.addColorStop(0, "#ff6029aa");
  glow.addColorStop(1, "#ff352000");
  c.fillStyle = glow;
  c.fillRect(0, 0, 640, 300);
  c.fillStyle = "#ffac69";
  c.beginPath();
  c.arc(320, 104, 53, 0, Math.PI * 2);
  c.fill();
  for (let i = 0; i < 430; i++) {
    c.fillStyle = i % 2 ? "#59153133" : "#260d2322";
    c.fillRect(
      Math.floor(rand() * 700 - 60),
      Math.floor(rand() * 195),
      Math.floor(12 + rand() * 68),
      1 + Math.floor(rand() * 3),
    );
  }
  function triangle(x: number, y: number, w: number, h: number) {
    c.beginPath();
    c.moveTo(x, y - h);
    c.lineTo(x + w, y);
    c.lineTo(x - w, y);
    c.fill();
  }
  for (let layer = 0; layer < 4; layer++) {
    const ink = ["#722035", "#42152c", "#240e21", "#100b16"][layer];
    let noise = 0;
    for (let x = 0; x < 640; x++) {
      noise = noise * 0.97 + rand() * 5 - 2.5;
      const y = Math.floor(
        180 +
          layer * 34 -
          Math.abs(x - 320) * 0.21 +
          Math.sin(x / 32 + layer * 3) * 15 +
          Math.sin(x / 13 + layer) * 6 +
          noise,
      );
      c.fillStyle = ink;
      c.fillRect(x, y, 1, 360 - y);
      if (layer >= 2 && rand() < 0.22) {
        const h = Math.floor(
          (rand() + 0.3) * (12 + Math.abs(x - 320) / 10) * (layer - 1),
        );
        for (let b = 0; b < 5; b++)
          triangle(x, y - (b * h) / 8, h * (0.18 - b * 0.025), h * 0.52);
      }
    }
    if (layer === 1) {
      for (const base of [92, 530]) {
        for (let i = -4; i <= 4; i++) {
          const x = base + 13 * i;
          const y = Math.floor(82 + Math.abs(i) * 12 + rand() * 28);
          c.fillStyle = ink;
          c.fillRect(x - 7, y, 15, 140);
          triangle(x, y + 1, 11, i === 0 ? 56 : 32);
          c.fillRect(x, y - 45, 1, 42);
          c.fillStyle = "#fa743c";
          for (let j = 0; j < 5; j++)
            if (rand() > 0.4) c.fillRect(x - 2, y + 5 + j * 9, 2, 4);
        }
      }
    }
  }
  const shade = c.createLinearGradient(0, 220, 0, 355);
  shade.addColorStop(0, "#0b061100");
  shade.addColorStop(1, "#0b0611");
  c.fillStyle = shade;
  c.fillRect(0, 220, 640, 140);
}

export function valley(scene: Phaser.Scene, shade = 0) {
  const key = "blood-valley";
  if (!scene.textures.exists(key)) {
    const surface = scene.textures.createCanvas(key, 640, 360)!;
    paintValley(surface.context);
    surface.refresh();
    surface.setFilter(Phaser.Textures.FilterMode.NEAREST);
  }
  scene.add.image(640, 360, key).setScale(2);
  if (shade) scene.add.rectangle(640, 360, 1280, 720, 0x0d0512, shade);
  for (let i = 0; i < 44; i++) {
    const ember = scene.add.rectangle(
      (i * 197) % 1280,
      425 + ((i * 37) % 220),
      2 + (i % 3),
      3,
      0xff9154,
    );
    scene.tweens.add({
      targets: ember,
      x: "+=54",
      y: "-=330",
      duration: 4000 + (i % 7) * 650,
      alpha: { from: 0.85, to: 0 },
      delay: (i * 173) % 4000,
      repeat: -1,
    });
  }
}
