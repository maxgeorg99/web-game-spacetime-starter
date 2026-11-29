import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { captureBalance, diffBalance } from './lib/patch-notes-balance';
import {
  compareVersions,
  displayVersion,
  normalizeVersion,
  packagePath,
  readPackage,
  readReleases,
  readSnapshot,
  releasesDir,
  snapshotPath,
  type Release,
} from './lib/patch-notes';

const [command, requestedVersion] = process.argv.slice(2);
const pkg = readPackage();
const previous = readSnapshot();
const [latest] = readReleases();
const balance = captureBalance();

if (command === 'check') {
  if (latest?.version !== pkg.version || previous.version !== pkg.version) {
    throw Error(
      'The current package version needs a matching patch-notes entry and balance snapshot.',
    );
  }
  if (diffBalance(previous.balance, balance).length) {
    throw Error(
      'Balance changed since the last release. Generate the next version before publishing.',
    );
  }
  console.log(`Patch notes v${displayVersion(pkg.version)} are ready.`);
} else if (command === 'release') {
  const version = normalizeVersion(requestedVersion ?? '');
  if (previous.version !== pkg.version || (latest && latest.version !== pkg.version)) {
    throw Error('The last release, balance snapshot and package version disagree.');
  }
  if (compareVersions(version, pkg.version) <= 0) {
    throw Error(`Choose a version above ${displayVersion(pkg.version)}.`);
  }
  const release: Release = {
    version,
    highlights: [],
    changes: diffBalance(previous.balance, balance),
  };
  const json = (value: object) => `${JSON.stringify(value, null, 2)}\n`;
  const file = resolve(releasesDir, `${version}.json`);
  writeFileSync(file, json(release), { flag: 'wx' });
  writeFileSync(snapshotPath, json({ version, balance }));
  writeFileSync(packagePath, json({ ...pkg, version }));
  console.log(
    `Generated patch-notes/releases/${version}.json. Add any player-facing highlights there.`,
  );
} else {
  throw Error('Use bun run patchnotes:release <version> or bun run patchnotes:check.');
}
