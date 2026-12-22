import { spawnSync } from 'node:child_process';
import { assertCleanAudit } from './lib/dependency-policy.ts';

// Temporary exception: plist 3.1.1 reaches the lockfile only through Electron build tools, which
// cannot load the fixed release. Conditions for removal: docs/dependency-policy.md.
const PLIST_ADVISORY = 'GHSA-rwwr-mcmf-whxp';

const result = spawnSync('bun', ['audit', '--prod', '--json', `--ignore=${PLIST_ADVISORY}`], {
  encoding: 'utf8',
  maxBuffer: 64 * 1024 * 1024,
});
if (result.error) throw result.error;
assertCleanAudit(result.status, result.stdout, [PLIST_ADVISORY]);
process.stdout.write(
  `[dependency-risk] PASS: no production advisories found (accepted exception: ${PLIST_ADVISORY}).\n`,
);
