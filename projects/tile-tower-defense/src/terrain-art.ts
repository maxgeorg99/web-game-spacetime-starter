import Phaser from 'phaser';
import { biomeDef, biomeIds, type BiomeId } from '../shared/config/biomes';
import { tiles, type TileId } from '../shared/config/island';
import { ruinedIsland } from '../shared/config/presentation';
import type { Point } from '../shared/game/model';

type Surface = TileId | 'road' | 'staging' | 'ash' | 'ruin';
const size = 96;
const columns = 5;
const colors = {
  sky: { dark: '#568448', light: '#d3e884', bloom: '#fff3ae', vein: '#82d9c8' },
  volcano: { dark: '#3f3844', light: '#a57557', bloom: '#ffbd63', vein: '#ed693c' },
  ocean: { dark: '#295964', light: '#73b59c', bloom: '#f5ad91', vein: '#64c8c0' },
  highlands: { dark: '#546440', light: '#bacc76', bloom: '#dbb9fb', vein: '#a4b8c2' },
};

function tint(color: number, shift = 0) {
  const channel = (number: number) => Math.max(0, Math.min(255, number + shift));
  return `rgb(${channel(color >> 16)},${channel((color >> 8) & 255)},${channel(color & 255)})`;
}

function paintTile(ctx: CanvasRenderingContext2D, biome: BiomeId, kind: Surface, variant: number) {
  const theme = biomeDef(biome);
  const ruined = kind === 'ash' || kind === 'ruin';
  const rock = ruined ? ruinedIsland : theme;
  const detail = colors[biome];
  const base =
    kind === 'ash'
      ? ruinedIsland.ash
      : kind === 'ruin'
        ? ruinedIsland.road
        : kind === 'staging'
          ? theme.paving
          : kind === 'road'
            ? theme.road
            : theme.terrain[kind];
  const dot = (color: string, x: number, y: number, w = 2, h = 2) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  };
  // Two-pixel steps follow the 2:1 projection. The lip and fractured basalt
  // are on each tile, so new coastlines never need a separate border pass.
  for (const sign of [-1, 1]) {
    const face = sign === 1 ? rock.cliffRight : rock.cliffLeft;
    for (let i = 0; i < 23; i++) {
      const x = sign === 1 ? i * 2 : -i * 2 - 2;
      const y = 22 - i;
      const joint = (i + variant * 3) % 9;
      const drop = 34 + ((Math.floor((i + variant) / 4) * 7 + variant) % 9);
      dot(tint(face, -38), x, y, 2, drop);
      dot(tint(face, joint === 0 ? -25 : joint === 1 ? 9 : -9), x, y, 2, drop - 4);
      dot(tint(face, joint === 0 ? -18 : joint === 1 ? 18 : 4), x, y, 2, 13 + joint);
      dot(tint(face, -24), x, y, 2, 7 + (joint % 3));
      dot(tint(base, sign === 1 ? -49 : -32), x, y, 2, 4 + (joint % 3));
      if (ruined) {
        continue;
      }
      if (joint === 0 && i !== 0) {
        dot(detail.vein, x, y + 14, 2, 5);
        dot(detail.vein, x + sign * 2, y + 18, 2, 3);
      }
      if (biome === 'volcano' && joint === 0) {
        dot(detail.bloom, x, y + 11, 2, 4);
      } else if (biome !== 'volcano' && joint === 4) {
        dot(detail.dark, x, y + 3, 2, 11 + variant * 2);
        dot(detail.dark, x - 2, y + 8, 2, 3);
        dot(detail.light, x, y + 8);
        dot(detail.dark, x + 2, y + 11, 2, 3);
      }
    }
  }
  for (let y = -23; y < 23; y++) {
    const half = 46 - Math.abs(2 * y + 1);
    dot(tint(base, variant * 2 - 3), -half, y, half * 2, 1);
    dot(tint(base, y < 0 ? 27 : -22), -half, y, 2, 1);
    dot(tint(base, y < 0 ? 14 : -34), half - 2, y, 2, 1);
  }
  if (kind === 'staging') {
    for (const [color, r, offset] of [
      [tint(base, -32), 23, 2],
      [tint(base, 38), 23, 0],
      [tint(base, -13), 20, 0],
    ] as const) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.ellipse(0, offset, r, r / 2, 0, 0, 2 * Math.PI);
      ctx.fill();
    }
    for (const dx of [-24, 21]) {
      dot('#ffe3a2', dx, -1, 4, 3);
    }
    return;
  }
  // Deterministic clusters, never random noise behind moving actors.
  const path = kind === 'road' || kind === 'ruin';
  for (let i = 0; i < (path ? 6 : 9); i++) {
    const a = ((i * 17 + variant * 11) % 34) - 17;
    const b = ((i * 7 + variant * 19) % 32) - 16;
    const x = a - b,
      y = Math.floor((a + b) / 2);
    const w = path ? 6 + 2 * (i % 3) : 3 + (i % 4);
    dot(tint(base, path ? -30 : -12), x - 3, y, w, 2);
    dot(tint(base, path ? 16 : 9), x - 2, y - 1, w - 2, 1);
  }
  if (kind !== 'meadow') {
    return;
  }
  for (const sign of [-1, 1]) {
    const x = sign * (14 + variant * 3),
      y = (variant - 1) * sign + 1;
    dot(detail.dark, x - 4, y, 9, 2);
    dot(detail.dark, x - 4, y - 2, 2, 4);
    dot(detail.dark, x, y - 5, 2, 5);
    dot(detail.dark, x + 4, y - 3, 2, 3);
    dot(detail.light, x - 2, y - 2);
    dot(detail.light, x + 2, y - 1);
    if (variant % 2 === 0 && sign === 1) {
      dot(detail.bloom, x - 1, y - 6, 3, 3);
      dot(detail.bloom, x + 4, y - 4);
    }
  }
}

function frame(surface: Surface, variant: number) {
  return surface === 'road' || surface === 'meadow' || surface === 'staging'
    ? `${surface}-${variant}`
    : surface;
}

/** One small atlas per biome. Grass, stones and cliff detail cost one image per cell. */
export function prepareTerrain(scene: Phaser.Scene) {
  const surfaces: Surface[] = [...tiles.map((tile) => tile.id), 'road', 'staging', 'ash', 'ruin'];
  for (const biome of biomeIds) {
    const key = `terrain-${biome}`;
    if (scene.textures.exists(key)) {
      continue;
    }
    const texture = scene.textures.createCanvas(key, size * columns, size * 5)!;
    const ctx = texture.context;
    let index = 0;
    for (const surface of surfaces) {
      const count = surface === 'road' || surface === 'meadow' || surface === 'staging' ? 4 : 1;
      for (let variant = 0; variant < count; variant++, index++) {
        const x = (index % columns) * size,
          y = Math.floor(index / columns) * size;
        ctx.save();
        ctx.translate(x + 48, y + 24);
        paintTile(ctx, biome, surface, variant);
        ctx.restore();
        texture.add(frame(surface, variant), 0, x, y, size, size);
      }
    }
    texture.refresh();
    texture.setFilter(Phaser.Textures.FilterMode.NEAREST);
  }
}
export function tileImage(
  scene: Phaser.Scene,
  biome: BiomeId,
  surface: Surface,
  cell: Point,
  point: Point,
) {
  const variant = (cell.x * 7 + cell.y * 3 + cell.x * cell.y) & 3;
  return scene.add
    .image(point.x, point.y, `terrain-${biome}`, frame(surface, variant))
    .setOrigin(0.5, 0.25);
}
