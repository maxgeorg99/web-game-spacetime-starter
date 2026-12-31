import Phaser from 'phaser';
import { oceanScenery } from '../shared/config/presentation';

/** Bounded, decorative backdrop; never participates in gameplay or input. */
export class OceanAtmosphere {
  private bubbles: Phaser.GameObjects.Image[] = [];
  private caustics: Phaser.GameObjects.Image[] = [];
  private shoals: Phaser.GameObjects.Image[] = [];

  constructor(private scene: Phaser.Scene) {
    this.prepareCurrent();
    const bubbleKey = 'ocean-bubble';
    if (!scene.textures.exists(bubbleKey)) {
      const texture = scene.textures.createCanvas(bubbleKey, 12, 12)!;
      const ctx = texture.context;
      ctx.strokeStyle = '#a9dbd3';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(6, 6, 4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#d9efe0';
      ctx.fillRect(3, 3, 2, 2);
      texture.refresh();
    }
    for (let i = 0; i < oceanScenery.bubbleCount; i++) {
      this.bubbles.push(scene.add.image(0, 0, bubbleKey).setDepth(-900));
    }
  }

  private prepareCurrent() {
    const causticKey = 'ocean-caustics';
    if (!this.scene.textures.exists(causticKey)) {
      const width = 256;
      const height = 152;
      const interval = 17;
      const texture = this.scene.textures.createCanvas(causticKey, width, height)!;
      const ctx = texture.context;
      const image = ctx.createImageData(width, height);
      const points = Array.from({ length: Math.ceil(height / interval) + 2 }, (_, row) =>
        Array.from({ length: Math.ceil(width / interval) + 2 }, (_, col) => ({
          x: (col - 1) * interval + ((col * 37 + row * 53 + col * row * 11) % 17),
          y: (row - 1) * interval + ((row * 41 + col * 29 + col * row * 7) % 17),
        })),
      );
      for (let y = 0; y < height; y++) {
        const row = Math.floor(y / interval) + 1;
        for (let x = 0; x < width; x++) {
          const col = Math.floor(x / interval) + 1;
          let nearest = Infinity;
          let second = Infinity;
          for (let j = row - 1; j <= row + 1; j++) {
            for (let i = col - 1; i <= col + 1; i++) {
              const point = points[j][i];
              const distance = (x - point.x) ** 2 + (y - point.y) ** 2;
              if (distance < nearest) {
                second = nearest;
                nearest = distance;
              } else if (distance < second) {
                second = distance;
              }
            }
          }
          // The fine lines are the edges between neighboring light cells.
          const edge = (second - nearest) / 40;
          const index = (x + y * width) * 4;
          image.data[index] = 161;
          image.data[index + 1] = 239;
          image.data[index + 2] = 204;
          image.data[index + 3] =
            Math.max(0, 1 - edge) * (25 + 35 * Math.sin((x + y * 1.7) / 27) ** 2);
        }
      }
      ctx.putImageData(image, 0, 0);
      texture.refresh();
    }
    const fishKey = 'ocean-shoal';
    if (!this.scene.textures.exists(fishKey)) {
      const texture = this.scene.textures.createCanvas(fishKey, 104, 35)!;
      const ctx = texture.context;
      ctx.fillStyle = '#082f44';
      // Stagger the fish so their tails stay distinct when the shoal is enlarged.
      for (const [x, y] of [
        [10, 16],
        [26, 7],
        [32, 26],
        [47, 15],
        [61, 29],
        [66, 6],
        [82, 21],
        [96, 12],
      ]) {
        ctx.beginPath();
        ctx.ellipse(x, y, 5, 2.5, 0, 0, Math.PI * 2);
        ctx.moveTo(x - 3, y);
        ctx.lineTo(x - 8, y - 3);
        ctx.lineTo(x - 8, y + 3);
        ctx.fill();
      }
      texture.refresh();
      texture.setFilter(Phaser.Textures.FilterMode.NEAREST);
    }
    for (let i = 0; i < 2; i++) {
      this.caustics.push(
        this.scene.add
          .image(0, 0, causticKey)
          .setDepth(-906)
          .setFlipX(i === 1),
      );
      this.shoals.push(
        this.scene.add
          .image(0, 0, fishKey)
          .setDepth(-903)
          .setFlipX(i === 1),
      );
    }
  }

  update(time: number, reducedMotion: boolean) {
    const { width, height, zoom, scrollX, scrollY } = this.scene.cameras.main;
    const left = scrollX + width / 2 - width / (2 * zoom);
    const top = scrollY + height / 2 - height / (2 * zoom);
    for (const [index, layer] of this.caustics.entries()) {
      const phase = time * 0.38 + index * 2.4;
      layer
        .setPosition(
          left + (width / 2 + Math.sin(phase * 0.37) * 17) / zoom,
          top + (height / 2 + Math.cos(phase * 0.43) * 14) / zoom,
        )
        .setDisplaySize((width * (1.14 + index * 0.27) + 35) / zoom, (height + 44) / zoom)
        .setAlpha(0.15 + Math.sin(phase) * 0.06);
      const span = width + 210;
      const travel = (width * (index ? 0.76 : 0.23) + time * (10 + index * 4)) % span;
      const x = index ? width + 105 - travel : travel - 105;
      const y = height * (index ? 0.29 : 0.56) + Math.sin(time * 0.24 + index) * 11;
      this.shoals[index]
        .setPosition(left + x / zoom, top + y / zoom)
        .setDisplaySize((146 + 30 * index) / zoom, (49 + 10 * index) / zoom)
        .setAlpha(0.54);
    }
    for (let i = 0; i < this.bubbles.length; i++) {
      const span = height + 40;
      const y = span - ((i * 137 + time * (8 + (i % 4))) % span);
      const x = ((i * 233.7) % width) + Math.sin(time * 0.4 + i) * 9;
      const size = 5 + (i % 4) * 2;
      this.bubbles[i]
        .setVisible(!reducedMotion)
        .setPosition(left + x / zoom, top + y / zoom)
        .setDisplaySize(size / zoom, size / zoom)
        .setAlpha(Math.min(0.3, y / 100, (span - y) / 100));
    }
  }

  destroy() {
    for (const image of [...this.bubbles, ...this.caustics, ...this.shoals]) {
      image.destroy();
    }
  }
}
