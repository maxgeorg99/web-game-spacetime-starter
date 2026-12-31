import Phaser from 'phaser';
import { paintMeadow } from './meadow-art';
import { biomeDef, biomeIds, type BiomeId } from '../shared/config/biomes';
import { tiles, type TileId } from '../shared/config/island';
import { ruinedIsland } from '../shared/config/presentation';
import type { Point } from '../shared/game/model';

type Surface = TileId | 'wild' | 'road' | 'staging' | 'ash' | 'ruin';
const size = 96;
const columns = 8;
const materials = { sky: 0, highlands: 1, ocean: 2, volcano: 3 };
const variants = 12;

function tint(color: number, shift = 0) {
  const channel = (number: number) => Math.max(0, Math.min(255, number + shift));
  return `rgb(${channel(color >> 16)},${channel((color >> 8) & 255)},${channel(color & 255)})`;
}

function paintTile(
  ctx: CanvasRenderingContext2D,
  material: HTMLImageElement,
  biome: BiomeId,
  kind: Exclude<Surface, 'wild'>,
  variant: number,
) {
  const theme = biomeDef(biome);
  const ruined = kind === 'ash' || kind === 'ruin';
  const rock = ruined ? ruinedIsland : theme;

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
  // The lower row holds sand, paving, stone and volcanic rock. Sample each
  // face in strips so the rock follows the stepped isometric silhouette.
  const cliff = !ruined && biome === 'volcano' ? 3 : 2;
  for (const sign of [-1, 1]) {
    const face = sign === 1 ? rock.cliffRight : rock.cliffLeft;
    const start = cliff * 443 + 10 + ((variant * 53 + (sign + 1) * 81) % 210);
    for (let i = 0; i < 23; i++) {
      const x = sign === 1 ? i * 2 : -i * 2 - 2;
      const y = 22 - i;
      const block = Math.floor((i + variant) / 4);
      const drop = 31 + ((block * 7 + variant * 11) % 10);
      dot(tint(face, -38), x, y, 2, drop + 2);
      ctx.drawImage(
        material,
        start + (sign === 1 ? i : 22 - i) * 9,
        466 + ((variant * 47) % 180),
        9,
        192,
        x,
        y,
        2,
        drop,
      );
      ctx.globalAlpha = ruined ? 0.8 : sign === 1 ? 0.48 : 0.16;
      dot(tint(face, -26), x, y, 2, drop);
      ctx.globalAlpha = 1;
      dot(tint(base, sign === 1 ? -55 : -38), x, y, 2, 3 + (block % 3));
    }
  }
  for (let y = -23; y < 23; y++) {
    const half = 46 - Math.abs(2 * y + 1);
    dot(tint(base, variant - 5), -half, y, half * 2, 1);
    dot(tint(base, y < 0 ? 14 : -14), -half, y, 2, 1);
    dot(tint(base, y < 0 ? 8 : -19), half - 2, y, 2, 1);
  }
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(0, -22);
  ctx.lineTo(44, 0);
  ctx.lineTo(0, 22);
  ctx.lineTo(-44, 0);
  ctx.closePath();
  ctx.clip();
  const path = kind === 'road' || kind === 'ruin';
  const swatch = path ? 4 : kind === 'staging' ? 5 : ruined ? 6 : materials[biome];
  const sx = (swatch % 4) * 443 + 12 + (variant % 4) * 68;
  const sy = Math.floor(swatch / 4) * 443 + 12 + Math.floor(variant / 4) * 125;
  ctx.globalAlpha = ruined ? 0.2 : kind === 'meadow' ? 0.94 : path ? 0.83 : 0.58;
  // Blend the meadow artwork toward the local grass palette while retaining its shading.
  if (swatch === materials.sky || swatch === materials.highlands) {
    ctx.globalAlpha *= 0.72;
    ctx.filter = 'saturate(60%)';
  }
  ctx.drawImage(material, sx, sy, 213, 162, -46, -23, 92, 46);
  ctx.globalAlpha = 1;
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
  }
  ctx.restore();
}

function countFrames(surface: Surface) {
  return surface === 'road' || surface === 'meadow' || surface === 'staging' || surface === 'wild'
    ? variants
    : 1;
}

function frame(surface: Surface, variant: number) {
  return countFrames(surface) > 1 ? `${surface}-${variant}` : surface;
}

/** One small atlas per biome. Grass, stones and cliff detail cost one image per cell. */
export function prepareTerrain(scene: Phaser.Scene) {
  const surfaces: Surface[] = [
    ...tiles.map((tile) => tile.id),
    'wild',
    'road',
    'staging',
    'ash',
    'ruin',
  ];
  const material = scene.textures.get('biome-ground').getSourceImage() as HTMLImageElement;
  const rows = Math.ceil(
    surfaces.reduce((total, surface) => total + countFrames(surface), 0) / columns,
  );
  for (const biome of biomeIds) {
    const key = `terrain-${biome}`;
    if (scene.textures.exists(key)) {
      continue;
    }
    const texture = scene.textures.createCanvas(key, size * columns, size * rows)!;
    const ctx = texture.context;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    let index = 0;
    for (const surface of surfaces) {
      const count = countFrames(surface);
      for (let variant = 0; variant < count; variant++, index++) {
        const x = (index % columns) * size,
          y = Math.floor(index / columns) * size;
        ctx.save();
        ctx.translate(x + 48, y + 24);
        paintTile(ctx, material, biome, surface === 'wild' ? 'meadow' : surface, variant);
        if (surface === 'wild') {
          paintMeadow(ctx, biome, variant);
        }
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
  // Stagger the pattern across rows. Adjacent plots keep their features when one is built on.
  const seed = cell.x * 5 + cell.y * 7 + Math.floor(cell.x / 2);
  const variant = ((seed % variants) + variants) % variants;
  return scene.add
    .image(point.x, point.y, `terrain-${biome}`, frame(surface, variant))
    .setOrigin(0.5, 0.25);
}
