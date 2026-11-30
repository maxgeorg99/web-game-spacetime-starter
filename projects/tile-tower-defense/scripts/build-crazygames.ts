import { build, loadEnv } from 'vite';
import { mkdir, readdir, stat } from 'node:fs/promises';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const env = { ...loadEnv('production', root, 'VITE_'), ...process.env };
const uri = env.VITE_SPACETIME_URI ?? '';
const provisioner = env.VITE_PROVISIONER_URL ?? '';
function publicEndpoint(value: string, protocols: string[]) {
  try {
    const url = new URL(value);
    return (
      protocols.includes(url.protocol) &&
      !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) &&
      !url.username &&
      !url.password
    );
  } catch {
    return false;
  }
}
if (!publicEndpoint(uri, ['https:', 'wss:']) || !env.VITE_COORDINATOR_DB) {
  throw Error('CrazyGames builds require a public HTTPS/WSS coordinator and database name.');
}
if (!publicEndpoint(provisioner, ['https:'])) {
  throw Error('CrazyGames builds require an absolute public HTTPS provisioning URL.');
}

const dist = resolve(root, 'dist/crazygames');
await build({
  root,
  mode: 'production',
  define: { 'import.meta.env.VITE_GUEST_ONLY': JSON.stringify('true') },
  build: {
    outDir: dist,
    // This upload contains only the game; account callback pages stay on our own host.
    rollupOptions: { input: resolve(root, 'index.html') },
  },
});

let count = 0;
let bytes = 0;
async function measure(directory: string) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = resolve(directory, entry.name);
    if (entry.isDirectory()) {
      await measure(path);
    } else {
      count++;
      bytes += (await stat(path)).size;
    }
  }
}
await measure(dist);
// Without SDK gameplay events, CrazyGames counts the entire build as initial download.
if (count > 1500 || bytes > 50_000_000) {
  throw Error('CrazyGames Basic Launch limit exceeded: 1,500 files or 50 MB without the SDK.');
}
if (!(await Bun.file(resolve(dist, 'index.html')).exists())) {
  throw Error('Missing CrazyGames index.html.');
}
const releases = resolve(root, '.local/releases');
await mkdir(releases, { recursive: true });
const stamp = new Date().toISOString().replaceAll(':', '-');
const archive = resolve(releases, `tile-tower-defense-crazygames-${stamp}.zip`);
const zip = Bun.spawn(['zip', '-q', '-r', archive, '.'], {
  cwd: dist,
  stdout: 'inherit',
  stderr: 'inherit',
});
if ((await zip.exited) !== 0) {
  throw Error('Could not package the CrazyGames upload ZIP. Install the zip command and retry.');
}
console.log(`CrazyGames guest build: ${count} files, ${(bytes / 1_000_000).toFixed(2)} MB.`);
console.log(`Upload: ${archive}`);
console.log(`Coordinator: ${env.VITE_COORDINATOR_DB}. Provisioner: ${provisioner}`);
