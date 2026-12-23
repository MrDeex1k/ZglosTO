import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readlinkSync,
  writeFileSync,
} from 'node:fs';
import { releaseDirectory, releaseManifestPath } from './lib/release-version.ts';

const checksumsPath = `${releaseDirectory}/file-checksums.sha256`;
mkdirSync(releaseDirectory, { recursive: true });
// Both files belong to the release, so they must exist before the tree is listed.
for (const path of [releaseManifestPath, checksumsPath]) {
  if (!existsSync(path)) writeFileSync(path, '');
}
const paths = execFileSync(
  'git',
  ['ls-files', '--cached', '--others', '--exclude-standard', '-z'],
  {
    encoding: 'utf8',
  },
)
  .split('\0')
  .filter((path: string) => path.length > 0 && existsSync(path))
  .filter((path: string) => lstatSync(path).isFile() || lstatSync(path).isSymbolicLink())
  .sort((left: string, right: string) => left.localeCompare(right));

writeFileSync(releaseManifestPath, `${paths.join('\n')}\n`);
const checksums = paths
  .filter((path: string) => path !== checksumsPath)
  .map((path: string) => {
    const contents = lstatSync(path).isSymbolicLink()
      ? Buffer.from(readlinkSync(path))
      : readFileSync(path);
    return `${createHash('sha256').update(contents).digest('hex')}  ${path}`;
  });
writeFileSync(checksumsPath, `${checksums.join('\n')}\n`);
process.stdout.write(
  `[release-manifest] PASS: ${String(paths.length)} existing candidate files listed; deleted and ignored artifacts excluded.\n`,
);
