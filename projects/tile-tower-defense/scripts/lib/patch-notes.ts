import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { BalanceChange, BalanceSnapshot } from './patch-notes-balance';

export type Release = {
  version: string;
  highlights: string[];
  changes: BalanceChange[];
};

export const notesDir = resolve(import.meta.dirname, '../../patch-notes');
export const packagePath = resolve(notesDir, '../package.json');
export const snapshotPath = resolve(notesDir, 'balance.json');
export const releasesDir = resolve(notesDir, 'releases');

export function displayVersion(version: string) {
  return version.replace(/\.0$/, '');
}

export function compareVersions(a: string, b: string) {
  const [aMajor, aMinor, aPatch] = a.split('.').map(Number);
  const [bMajor, bMinor, bPatch] = b.split('.').map(Number);
  return aMajor - bMajor || aMinor - bMinor || aPatch - bPatch;
}

export function normalizeVersion(version: string) {
  if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)(\.(0|[1-9]\d*))?$/.test(version)) {
    throw Error('Use a numeric version such as 0.69 or 0.69.1.');
  }
  return version.split('.').length === 2 ? `${version}.0` : version;
}

export function readReleases(): Release[] {
  return readdirSync(releasesDir)
    .filter((file) => file.endsWith('.json'))
    .map((file) => {
      const release = JSON.parse(readFileSync(resolve(releasesDir, file), 'utf8')) as Release;
      if (
        normalizeVersion(release.version) !== release.version ||
        file !== `${release.version}.json`
      ) {
        throw Error(`Invalid release version in ${file}.`);
      }
      return release;
    })
    .sort((a, b) => compareVersions(b.version, a.version));
}

export function readPackage(): { version: string } {
  return JSON.parse(readFileSync(packagePath, 'utf8'));
}

export function readSnapshot(): { version: string; balance: BalanceSnapshot } {
  return JSON.parse(readFileSync(snapshotPath, 'utf8'));
}
