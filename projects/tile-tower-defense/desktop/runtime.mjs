// Runtime binaries and the accompanying CLI are from the same upstream release
// as both server modules and the SDK. No installer is shipped to the player.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, readdir, copyFile, chmod } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const version = '2.19.0';
const targets = {
  'darwin-arm64': [
    'aarch64-apple-darwin',
    'a63ec3e14e7671bf5b76450c0c714b85dd53e8389cb18846cbd85096508c411f',
  ],
  'darwin-x64': [
    'x86_64-apple-darwin',
    '00814985ac09171b7a976138a684e4b00e4f8988d8ecb792fe4c0b10fec0616c',
  ],
  'linux-x64': [
    'x86_64-unknown-linux-gnu',
    '11d3974a5c95ba54788fb905a82df3d3a210a55c9e5c7f6c6444c757007fcb77',
  ],
  'win32-x64': [
    'x86_64-pc-windows-msvc',
    '6531adb09cbce0447ff00ae02abfdd95d20725bceb3717bf777c49fa08e9a4ff',
  ],
};
const target = targets[`${process.platform}-${process.arch}`];
if (!target) throw Error('Unsupported desktop target');
const [triple, digest] = target;
const windows = process.platform === 'win32';
const extension = windows ? '.exe' : '';
const archive = `spacetime-${triple}.${windows ? 'zip' : 'tar.gz'}`;
const root = resolve(import.meta.dirname, '..');
const cache = join(root, '.local', 'desktop', version, triple);
export const server = join(root, 'desktop', 'dist', 'server');
export const cli = join(cache, `spacetimedb-cli${extension}`);
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

export async function prepareRuntime() {
  for (const project of ['', 'coordinator', 'spacetimedb']) {
    const pkg = JSON.parse(await readFile(join(root, project, 'package.json'), 'utf8'));
    if (pkg.dependencies.spacetimedb !== version) {
      throw Error('Update the pinned desktop runtime and checksums.');
    }
  }
  await mkdir(cache, { recursive: true });
  await mkdir(server, { recursive: true });
  const path = join(cache, archive);
  if (sha256(await readFile(path).catch(() => '')) !== digest) {
    execFileSync(
      'curl',
      [
        '-fsSL',
        '--retry',
        '3',
        '-o',
        path,
        `https://github.com/clockworklabs/SpacetimeDB/releases/download/v${version}/${archive}`,
      ],
      { stdio: 'inherit' },
    );
    if (sha256(await readFile(path)) !== digest) throw Error('SpacetimeDB checksum mismatch.');
  }
  // bsdtar on Windows also reads zip.
  const tar = windows ? join(process.env.SystemRoot, 'System32', 'tar.exe') : 'tar';
  execFileSync(tar, ['-xf', archive], { cwd: cache });
  const entries = await readdir(cache, { recursive: true });
  for (const name of ['spacetimedb-cli', 'spacetimedb-standalone']) {
    const file = name + extension;
    const source = entries.find(
      (entry) => entry === file || entry.endsWith('/' + file) || entry.endsWith('\\' + file),
    );
    if (!source) throw Error(`Missing ${file} in ${archive}`);
    const destination = name === 'spacetimedb-cli' ? cli : join(server, file);
    if (join(cache, source) !== destination) await copyFile(join(cache, source), destination);
    if (!windows) await chmod(destination, 0o755);
  }
  await copyFile(
    join(root, 'node_modules', 'spacetimedb', 'LICENSE.txt'),
    join(server, 'LICENSE-SpacetimeDB.txt'),
  );
}
