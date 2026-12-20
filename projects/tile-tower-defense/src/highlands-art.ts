import Phaser from 'phaser';
import { highlandsScenery } from '../shared/config/presentation';

/** Three crisp mountain planes, cached independently from the other biomes. */
export function highlandsTextures(scene: Phaser.Scene): string[] {
  return highlandsScenery.layers.map((_, layer) => {
    const key = `highlands-ridge-${layer}`;
    if (scene.textures.exists(key)) {
      return key;
    }
    const texture = scene.textures.createCanvas(key, 640, 320)!;
    const ctx = texture.context;
    const palette = highlandsScenery.colors;
    const polygon = (points: number[][], color: string) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.closePath();
      ctx.fill();
    };
    for (let i = 0; i < 7; i++) {
      const x = i * 112 - 32;
      const peak = 48 + ((i * 37 + layer * 43) % 92);
      const summit = x + 76;
      polygon(
        [
          [x - 42, 320],
          [x + 28, peak + 56],
          [summit, peak],
          [x + 117, peak + 51],
          [x + 192, 320],
        ],
        palette.rock[layer],
      );
      polygon(
        [
          [summit, peak],
          [x + 117, peak + 51],
          [x + 192, 320],
          [x + 82, 320],
          [x + 91, peak + 75],
        ],
        palette.shade[layer],
      );
      polygon(
        [
          [x + 28, peak + 56],
          [summit, peak],
          [x + 91, peak + 30],
          [x + 71, peak + 22],
          [x + 59, peak + 40],
          [x + 47, peak + 36],
        ],
        palette.cap[layer],
      );
      if (layer > 0) {
        polygon(
          [
            [x - 10, 320],
            [x + 33, 226],
            [x + 72, 251],
            [x + 100, 320],
          ],
          palette.moss[layer],
        );
      }
    }
    if (layer === 2) {
      // Stagger the treeline so it remains visible above the action dock.
      for (let band = 0; band < 2; band++) {
        ctx.fillStyle = band ? '#284844' : '#405e55';
        for (let x = 0; x < 640; x += 5) {
          const base = Math.round(150 + band * 19 + 20 * Math.sin(x / 64) + 8 * Math.sin(x / 17));
          const height = 12 + ((x * 37) % 29);
          ctx.fillRect(x, base, 6, 320 - base);
          for (let y = 0; y < height; y += 2) {
            const w = Math.floor(y / 6) + (y % 3);
            ctx.fillRect(x - w, base - height + y, 2 * w + 1, 4);
          }
        }
      }
    }
    texture.refresh();
    texture.setFilter(Phaser.Textures.FilterMode.NEAREST);
    return key;
  });
}
