import type Phaser from 'phaser';
import { OceanAtmosphere } from './OceanAtmosphere';
import type { BiomeId } from '../shared/config/biomes';

const frames = { sky: [0, 0], highlands: [1, 0], ocean: [0, 1], volcano: [1, 1] };
const lavaFrames = 12;

function backdrop(scene: Phaser.Scene, biome: BiomeId) {
  const texture = scene.textures.get('biome-skies');
  const [col, row] = frames[biome];
  if (!texture.has(biome)) {
    texture.add(biome, 0, col * 768 + 2, row * 512 + 2, 764, 508);
  }
  const image = scene.add.image(0, 0, 'biome-skies', biome);
  if (biome === 'volcano') {
    image.setTint(0xdddfee);
  }
  return image;
}

// Only the hot channels in the painting catch the moving highlights. Bake once per game.
function prepareLava(scene: Phaser.Scene) {
  if (scene.textures.exists('lava-current')) {
    return;
  }
  const w = 382,
    h = 254;
  const atlas = scene.textures.createCanvas('lava-current', w * 4, h * 3)!;
  const ctx = atlas.context;
  ctx.drawImage(
    scene.textures.get('biome-skies').getSourceImage() as HTMLImageElement,
    770,
    514,
    764,
    508,
    0,
    0,
    w,
    h,
  );
  const source = ctx.getImageData(0, 0, w, h).data;
  const lit = ctx.createImageData(w, h);
  for (let f = 0; f < lavaFrames; f++) {
    for (let i = 0; i < source.length; i += 4) {
      const heat = Math.max(
        0,
        Math.min(1, (source[i] - 175) / 60, (source[i] - source[i + 2] - 80) / 80),
      );
      if (!heat) {
        continue;
      }
      const x = (i / 4) % w,
        y = Math.floor(i / 4 / w);
      const wave = Math.sin(y * 0.34 + Math.sin(x * 0.17) * 1.8 - (f * 2 * Math.PI) / lavaFrames);
      lit.data[i] = 255;
      lit.data[i + 1] = 209;
      lit.data[i + 2] = 92;
      lit.data[i + 3] = heat * (1 + wave) * 42;
    }
    const x = (f % 4) * w,
      y = Math.floor(f / 4) * h;
    ctx.putImageData(lit, x, y);
    atlas.add(f, 0, x, y, w, h);
  }
  atlas.refresh();
}

function prepareMist(scene: Phaser.Scene) {
  if (scene.textures.exists('mist')) {
    return;
  }
  const texture = scene.textures.createCanvas('mist', 256, 96)!;
  const ctx = texture.context;
  for (const [x, y, r] of [
    [35, 62, 30],
    [76, 52, 43],
    [116, 48, 48],
    [148, 57, 38],
    [185, 53, 40],
    [220, 66, 29],
  ]) {
    const glow = ctx.createRadialGradient(x, y, 0, x, y, r);
    glow.addColorStop(0, '#ffffffdd');
    glow.addColorStop(1, '#ffffff00');
    ctx.fillStyle = glow;
    ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  texture.refresh();
}

export class IslandAtmosphere {
  private sky: Phaser.GameObjects.Image;
  private clouds: Phaser.GameObjects.Image[] = [];
  private birds: Phaser.GameObjects.Graphics[] = [];
  private drift = 0;
  private ocean?: OceanAtmosphere;
  private lava?: Phaser.GameObjects.Image;
  private motion = matchMedia('(prefers-reduced-motion: reduce)');

  constructor(
    private scene: Phaser.Scene,
    readonly biome: BiomeId = 'sky',
  ) {
    this.sky = backdrop(scene, biome).setDepth(-1000);
    if (biome === 'ocean') {
      this.ocean = new OceanAtmosphere(scene);
    } else {
      prepareMist(scene);
      for (let i = 0; i < 8; i++) {
        this.clouds.push(
          scene.add
            .image(0, 0, 'mist')
            .setDepth(-950)
            .setTint(biome === 'volcano' ? 0xcb7262 : 0xffffff),
        );
      }
    }
    if (biome === 'volcano') {
      prepareLava(scene);
      this.lava = scene.add.image(0, 0, 'lava-current', 0).setDepth(-990);
    } else if (biome === 'highlands') {
      for (let i = 0; i < 3; i++) {
        this.birds.push(scene.add.graphics().setDepth(-930));
      }
    }
    this.update(0);
  }

  update(delta: number) {
    const reduced = this.motion.matches;
    if (!reduced && !document.hidden) {
      this.drift += Math.min(delta, 100) / 1000;
    }
    const time = this.drift;
    const { width, height, zoom, scrollX, scrollY } = this.scene.cameras.main;
    const cx = scrollX + width / 2,
      cy = scrollY + height / 2;
    const w = width / zoom,
      h = height / zoom;
    const pan = reduced ? 0 : Math.tanh((cx - 500) / 1000);
    // Keep landmarks in frame on portrait screens and allow gentle camera parallax.
    const bw = Math.min(1.45 * w, Math.max(w * 1.06, h * 1.5));
    const bh = Math.min(1.26 * h, Math.max(h * 1.04, w / 1.5));
    this.sky.setPosition(cx - pan * w * 0.025, cy).setDisplaySize(bw, bh);
    this.ocean?.update(time, reduced);
    this.lava
      ?.setPosition(this.sky.x, cy)
      .setDisplaySize(bw, bh)
      .setFrame(Math.floor(time * 6) % lavaFrames);
    for (const [i, cloud] of this.clouds.entries()) {
      const layer = i % 3;
      const travel = ((i * 0.382 + time * (0.003 + layer * 0.002) - pan * 0.04 + 1) % 1) - 0.5;
      const altitude = this.biome === 'volcano' ? 0.26 : ((i * 0.277) % 0.84) - 0.4;
      cloud
        .setPosition(cx + travel * 1.8 * w, cy + (altitude + Math.sin(time * 0.16 + i) * 0.035) * h)
        .setDisplaySize(w * (0.42 + layer * 0.14), h * (this.biome === 'sky' ? 0.24 : 0.13))
        .setAlpha(this.biome === 'sky' ? 0.46 : 0.28);
    }
    for (const [i, bird] of this.birds.entries()) {
      const progress = (0.22 + time / 36 - i * 0.04) % 1;
      const wing = -4 + Math.sin(time * 6 + i) * Math.max(0, Math.cos(time * 1.4 + i)) * 6;
      bird
        .setPosition(
          cx + (progress - 0.5) * 1.2 * w,
          cy + (-0.31 + i * 0.042 + Math.sin(progress * 8) * 0.065) * h,
        )
        .setScale((1 - i * 0.18) / zoom)
        .clear()
        .fillStyle(0x263345, 0.77)
        .beginPath()
        .moveTo(-12, wing)
        .lineTo(-5, wing * 0.7)
        .lineTo(0, 0)
        .lineTo(6, wing * 0.7)
        .lineTo(12, wing)
        .lineTo(5, wing * 0.7 + 2)
        .lineTo(0, 3)
        .lineTo(-6, wing * 0.7 + 2)
        .closePath()
        .fillPath();
    }
  }

  destroy() {
    this.ocean?.destroy();
    this.lava?.destroy();
    this.sky.destroy();
    for (const item of [...this.birds, ...this.clouds]) {
      item.destroy();
    }
  }
}
