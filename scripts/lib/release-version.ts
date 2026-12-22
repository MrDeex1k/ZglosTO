import { readFileSync } from 'node:fs';

const { version } = JSON.parse(readFileSync('package.json', 'utf8')) as { version?: unknown };
if (typeof version !== 'string' || !/^\d+\.\d+\.\d+$/u.test(version)) {
  throw new Error('Root package.json must declare a semantic release version');
}

/** Release version shared by every workspace; the root package.json is the only source. */
export const releaseVersion: string = version;
export const releaseDirectory = `docs/releases/${releaseVersion}`;
export const releaseManifestPath = `${releaseDirectory}/file-manifest.txt`;
