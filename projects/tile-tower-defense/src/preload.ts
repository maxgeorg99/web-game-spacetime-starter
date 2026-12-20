import { art, effects, type AssetPack, type SheetCrop } from 'virtual:game-assets';
import { assetUrl, cacheAsset } from './assets';

export type PreparedArt = Map<string, { image: HTMLImageElement; sheet?: SheetCrop }>;
async function download(pack: AssetPack, progress?: (value: number) => void) {
  const response = await fetch(pack.url, { signal: AbortSignal.timeout(60000) });
  if (!response.ok) {
    throw Error(`Game assets: HTTP ${response.status}`);
  }
  const expected = Math.max(...pack.files.map((f) => f.offset + f.length));
  const data =
    response.body && progress
      ? await readWithProgress(response.body, expected, progress)
      : await response.blob();
  if (data.size !== expected) {
    throw Error('Incomplete game assets');
  }
  const urls = new Map<number, string>();
  return pack.files.map((file) => {
    const { offset, length, type } = file;
    const url = urls.get(offset) ?? URL.createObjectURL(data.slice(offset, offset + length, type));
    urls.set(offset, url);
    return { ...file, url };
  });
}
async function readWithProgress(
  stream: ReadableStream<Uint8Array>,
  expected: number,
  progress: (value: number) => void,
) {
  const reader = stream.getReader();
  const bytes = new Uint8Array(expected);
  let received = 0;
  let percent = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }
    bytes.set(value, received);
    received += value.length;
    const next = Math.floor((90 * received) / expected);
    if (next > percent) {
      progress(next / 100);
      percent = next;
    }
  }
  if (received !== expected) {
    throw Error('Incomplete game assets');
  }
  return new Blob([bytes]);
}
async function decode(url: string) {
  const image = new Image();
  image.src = url;
  await image.decode();
  return image;
}

export async function prepareArt(progress: (fraction: number) => void): Promise<PreparedArt> {
  const ready: PreparedArt = new Map();
  // CSS-only surfaces can otherwise wait for the first dialog or biome change.
  const theme = () =>
    Promise.all(
      [
        'card-bg.webp',
        'input-frame.webp',
        'button-bg-sm.webp',
        'button-bg-with-frame-sm.webp',
        'tab-list-active.webp',
        'scroll-content.webp',
        'scroll-handle.png',
      ].map((file) => decode(assetUrl('art/ui/warcraftcn/' + file))),
    );
  const files = await download(art, progress);
  try {
    for (const image of await theme()) {
      ready.set(image.src, { image });
    }
    const decoded = new Map<string, Promise<HTMLImageElement>>();
    let count = 0;
    await Promise.all(
      files.map(async (file) => {
        const pending = decoded.get(file.url) ?? decode(file.url);
        decoded.set(file.url, pending);
        const image = await pending;
        ready.set(file.path, { image, sheet: file.sheet });
        if (++count % 48 === 0 || count === files.length) {
          progress(0.9 + (0.1 * count) / files.length);
        }
      }),
    );
    for (const file of files) {
      cacheAsset(file.path, file.url);
      const frame = file.path.match(/\/(avatar-\w+)-small\.webp$/);
      if (frame) {
        document.documentElement.style.setProperty('--' + frame[1], `url("${file.url}")`);
      }
    }
    return ready;
  } catch (error) {
    for (const url of new Set(files.map((file) => file.url))) {
      URL.revokeObjectURL(url);
    }
    throw error;
  }
}

// Audio failure must never block world entry. Keep the long soundtrack streaming.
let sounds: Promise<void> | undefined;
export function prepareSounds() {
  sounds ??= download(effects)
    .then((files) => {
      for (const file of files) {
        cacheAsset(file.path, file.url);
      }
    })
    .catch((error) => {
      sounds = undefined;
      console.warn('Sound effects unavailable', error);
    });
  return sounds;
}
