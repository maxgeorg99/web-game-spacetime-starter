import { execFileSync } from 'node:child_process';
import { copyFile, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { packager } from '@electron/packager';
import sharp from 'sharp';
import { build } from 'vite';
import { cli, prepareRuntime, server } from './runtime.mjs';

const root = resolve(import.meta.dirname, '..');
const out = join(root, 'desktop', 'dist');
const app = join(out, 'app');
const upload = join(out, 'upload');
const mac = process.platform === 'darwin';
const windows = process.platform === 'win32';
const name = 'Tiled Tower Defense';
const executableName = mac ? name : 'TiledTowerDefense';
const entry = mac ? name + '.app' : executableName + (windows ? '.exe' : '');
const json = async (path) => JSON.parse(await readFile(join(root, path), 'utf8'));
const { version } = await json('package.json');
const { devDependencies } = await json('desktop/package.json');
const run = (binary, args) => execFileSync(binary, args, { cwd: root, stdio: 'inherit' });

async function gameIcon() {
  const icon = join(root, 'public/art/keep.png');
  const png = (size) =>
    sharp(icon)
      .resize(size, size, {
        fit: 'contain',
        background: 'transparent',
        kernel: 'nearest',
      })
      .png();
  if (mac) {
    const directory = join(out, 'keep.iconset');
    await mkdir(directory);
    for (const size of [16, 32, 128, 256, 512]) {
      for (const scale of [1, 2]) {
        const file = `icon_${size}x${size}${scale === 2 ? '@2x' : ''}.png`;
        await png(size * scale).toFile(join(directory, file));
      }
    }
    run('iconutil', ['-c', 'icns', directory]);
    return join(out, 'keep.icns');
  }
  if (windows) {
    // A PNG-backed ICO with native sizes for both Explorer and the taskbar.
    const sizes = [16, 32, 48, 64, 128, 256];
    const images = await Promise.all(sizes.map((size) => png(size).toBuffer()));
    const header = Buffer.alloc(6 + 16 * images.length);
    header.writeUInt16LE(1, 2);
    header.writeUInt16LE(images.length, 4);
    let offset = header.length;
    images.forEach((image, i) => {
      const row = 6 + 16 * i;
      header[row] = header[row + 1] = sizes[i] % 256;
      header.writeUInt16LE(1, row + 4);
      header.writeUInt16LE(32, row + 6);
      header.writeUInt32LE(image.length, row + 8);
      header.writeUInt32LE(offset, row + 12);
      offset += image.length;
    });
    const destination = join(out, 'keep.ico');
    await writeFile(destination, Buffer.concat([header, ...images]));
    return destination;
  }
}

// Only stage the compiled app and the explicit server payload. Never package
// the checkout, node_modules, developer credentials or local worlds.
await rm(out, { recursive: true, force: true });
await mkdir(app, { recursive: true });
await prepareRuntime();
for (const [module, filename] of [
  ['coordinator', 'coordinator.js'],
  ['spacetimedb', 'world.js'],
]) {
  run(cli, ['build', '--module-path', module]);
  await copyFile(join(root, module, 'dist/bundle.js'), join(server, filename));
}
await build({
  root,
  mode: 'production',
  build: { outDir: join(app, 'web') },
});
for (const file of ['main', 'preload']) {
  run('bun', [
    'build',
    `desktop/${file}.ts`,
    '--target=node',
    '--format=cjs',
    '--external=electron',
    '--outfile',
    join(app, file + '.cjs'),
  ]);
}
await writeFile(
  join(app, 'package.json'),
  JSON.stringify({
    name: 'tiled-tower-defense',
    productName: name,
    author: 'UcFreakyy',
    version,
    main: 'main.cjs',
  }),
);
const [directory] = await packager({
  dir: app,
  out: join(out, 'packaged'),
  name,
  executableName,
  appVersion: version,
  appBundleId: 'com.maxgeorg.tiletowerdefense',
  appCategoryType: 'public.app-category.strategy-games',
  asar: true,
  extraResource: [server],
  prune: false,
  icon: await gameIcon(),
  electronVersion: devDependencies.electron,
  download: { checksums: await json('desktop/node_modules/electron/checksums.json') },
});
await rename(directory, upload);
if (mac) {
  // A local signature allows the renamed app to run on Apple silicon. This is
  // not a Developer ID signature or Apple notarization.
  run('codesign', ['--force', '--deep', '--sign', '-', join(upload, entry)]);
  run('codesign', ['--verify', '--deep', '--strict', join(upload, entry)]);
}
await writeFile(join(upload, '.itch.toml'), `[[actions]]\nname = "play"\npath = "${entry}"\n`);
await copyFile(join(server, 'LICENSE-SpacetimeDB.txt'), join(upload, 'LICENSE-SpacetimeDB.txt'));
console.log(`Packaged ${entry} ${version} (${process.arch}) in ${upload}`);
