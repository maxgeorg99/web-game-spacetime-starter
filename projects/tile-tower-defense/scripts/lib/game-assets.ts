import type { PackedFile } from 'virtual:game-assets';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import sharp from 'sharp';
import type { Plugin } from 'vite';
import { images, sheets } from '../../src/art';
import { deathSheets } from '../../shared/config/death-art';
import { idleSheets } from '../../shared/config/idle-art';
import { recruitEffectSheets } from '../../shared/config/recruit-effect-art';
import { factions, factionArt, type Faction } from '../../shared/config/factions';
import { comCaptains } from '../../shared/config/com';
import { biomes } from '../../shared/config/biomes';
import { units, skillTrees, uiIcons } from '../../shared/config';
import { soundCues } from '../../shared/config/audio';

const strips = { ...sheets, ...deathSheets, ...idleSheets, ...recruitEffectSheets };
const artwork = new Set([
  ...images,
  ...Object.keys(strips),
  ...Object.values(uiIcons),
  ...skillTrees.flatMap((tree) => tree.nodes.map((node) => node.icon)),
  ...comCaptains.map((c) => c.portrait),
  ...Object.values(factions).map((f) => f.avatar),
  ...units.flatMap((unit) => [
    unit.avatar,
    ...Object.keys(factions).map((faction) => factionArt(unit.avatar, faction as Faction)),
  ]),
]);
type FileSource = Omit<PackedFile, 'length' | 'offset'> & { bytes: Buffer };

/** One common crop per animation preserves relative motion and the original pivot.
 * Wrap long strips into rows so every texture fits even a 2048px device. */
async function encodeStrip(key: string, source: Buffer) {
  const { size, frames } = strips[key];
  const { data, info } = await sharp(source)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  if (info.width !== size * frames || info.height !== size || info.channels !== 4) {
    throw Error(`Unexpected sprite grid for ${key}: ${info.width}×${info.height}`);
  }
  let left = size,
    top = size,
    right = 0,
    bottom = 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < info.width; x++) {
      if (!data[(y * info.width + x) * 4 + 3]) {
        continue;
      }
      left = Math.min(left, x % size);
      right = Math.max(right, (x % size) + 1);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y + 1);
    }
  }
  if (right <= left) {
    throw Error(`Empty sprite strip: ${key}`);
  }
  // The procedural fall reads absolute source rectangles.
  if (key === 'death/torch_goblin') {
    left = top = 0;
    right = bottom = size;
  }
  const width = right - left,
    height = bottom - top;
  const columns = Math.min(frames, Math.floor(2048 / width));
  const raw = {
    width: width * columns,
    height: height * Math.ceil(frames / columns),
    channels: 4 as const,
  };
  if (raw.height > 2048) {
    throw Error(`Oversized sprite grid: ${key}`);
  }
  const pixels = Buffer.alloc(raw.width * raw.height * 4);
  for (let i = 0; i < frames; i++) {
    for (let y = 0; y < height; y++) {
      const start = ((y + top) * info.width + i * size + left) * 4;
      const dest = ((Math.floor(i / columns) * height + y) * raw.width + (i % columns) * width) * 4;
      data.copy(pixels, dest, start, start + width * 4);
    }
  }
  const bytes = await sharp(pixels, { raw }).webp({ lossless: true, effort: 3 }).toBuffer();
  return { bytes, sheet: { size, left, top, width, height, columns, frames } };
}
async function encodeArt(root: string, key: string): Promise<FileSource> {
  const path = `art/${key}.png`;
  const source = await readFile(resolve(root, 'public', path));
  if (key === 'biome-skies' || key === 'biome-ground') {
    return {
      path,
      type: 'image/webp',
      bytes: await sharp(source).webp({ quality: 92 }).toBuffer(),
    };
  }
  if (strips[key]) {
    return { path, type: 'image/webp', ...(await encodeStrip(key, source)) };
  }
  const size = key.startsWith('captains/')
    ? 256
    : key.startsWith('icons/')
      ? 96
      : key.includes('avatars/')
        ? 128
        : undefined;
  if (!size) {
    return { path, type: 'image/png', bytes: source };
  }
  const bytes = await sharp(source)
    .resize(size, size, { fit: 'inside', withoutEnlargement: true })
    .webp({ lossless: !key.startsWith('captains/'), quality: 90 })
    .toBuffer();
  return { path, type: 'image/webp', bytes };
}
function pack(entries: FileSource[]) {
  // Several legacy textures are identical to the red faction strips.
  const chunks: Buffer[] = [];
  const bySize = new Map<number, { bytes: Buffer; offset: number }[]>();
  let length = 0;
  const files = entries.map(({ bytes, ...entry }) => {
    const sameSize = bySize.get(bytes.length) ?? [];
    let match = sameSize.find((source) => source.bytes.equals(bytes));
    if (!match) {
      match = { bytes, offset: length };
      sameSize.push(match);
      bySize.set(bytes.length, sameSize);
      chunks.push(bytes);
      length += bytes.length;
    }
    return { ...entry, offset: match.offset, length: bytes.length };
  });
  return { files, source: Buffer.concat(chunks) };
}
export async function gamePacks(root: string) {
  const keys = [...artwork];
  const entries: FileSource[] = [];
  // Bound native decode memory during builds.
  for (let i = 0; i < keys.length; i += 8) {
    entries.push(...(await Promise.all(keys.slice(i, i + 8).map((key) => encodeArt(root, key)))));
  }
  for (const frame of ['human', 'elf', 'orc', 'default']) {
    const path = 'art/ui/warcraftcn/avatar-' + frame + '-small.webp';
    entries.push({
      path,
      type: 'image/webp',
      bytes: await readFile(resolve(root, 'public', path)),
    });
  }
  for (const biome of Object.values(biomes)) {
    const path = 'art/' + biome.thumbnail;
    entries.push({
      path,
      type: 'image/svg+xml',
      bytes: await readFile(resolve(root, 'public', path)),
    });
  }
  const effects = await Promise.all(
    Object.values(soundCues).map(async (cue) => {
      const path = 'audio/' + cue.file;
      return {
        path,
        type: path.endsWith('.ogg') ? 'audio/ogg' : 'audio/mpeg',
        bytes: await readFile(resolve(root, 'public', path)),
      };
    }),
  );
  return { art: pack(entries), effects: pack(effects) };
}

/** Content-hashed packs in releases, identical bytes from the local dev server. */
export function gameAssets(): Plugin {
  const id = 'virtual:game-assets';
  const devFiles = new Map<string, Buffer>();
  let root: string;
  let dev = false;
  return {
    name: 'game-assets',
    configResolved(config) {
      root = config.root;
      dev = config.command === 'serve';
    },
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const data = devFiles.get(request.url?.split('?')[0] ?? '');
        if (!data) {
          next();
          return;
        }
        response.setHeader('Content-Type', 'application/octet-stream');
        response.setHeader('Cache-Control', 'no-store');
        response.end(data);
      });
    },
    resolveId(key) {
      if (key === id) {
        return '\0' + id;
      }
    },
    async load(key) {
      if (key !== '\0' + id) {
        return;
      }
      const bundles = await gamePacks(root);
      return Object.entries(bundles)
        .map(([name, { files, source }]) => {
          const file = 'game-' + name + '.bin';
          if (dev) {
            devFiles.set('/' + file, source);
          }
          const url = dev
            ? JSON.stringify('/' + file)
            : `import.meta.ROLLUP_FILE_URL_${this.emitFile({ type: 'asset', name: file, source })}`;
          return `export const ${name} = {url:${url}, files:${JSON.stringify(files)}};`;
        })
        .join('\n');
    },
  };
}
