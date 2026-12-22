import assert from 'node:assert/strict';
import { execFile, execFileSync, spawnSync } from 'node:child_process';
import {
  cpSync,
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  symlinkSync,
  statSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:https';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { checkClusterProduction } from './check-cluster-production.ts';
import { checkDockerWorkspaces } from './check-docker-workspaces.ts';
import {
  assertLocalDockerEndpoint,
  cryptMappings,
  cryptStatusProblems,
  evaluateClusterVolumes,
  parseCryptStatus,
  resolveFilesystemSources,
} from './verify-volume-encryption.ts';

const root = resolve(import.meta.dirname, '..');
const render = (profile: string) =>
  execFileSync('kubectl', ['kustomize', `k8s/overlays/${profile}`], {
    cwd: root,
    encoding: 'utf8',
  });

test('Docker allowlists include transitive workspace dependencies and reject missing sources', () => {
  checkDockerWorkspaces(root);
  const fixture = mkdtempSync(join(tmpdir(), 'zglosto-context-'));
  try {
    for (const directory of ['backend', 'authorization', 'frontend', 'llm_gateway']) {
      mkdirSync(join(fixture, directory), { recursive: true });
      for (const file of ['package.json', 'Dockerfile', 'Dockerfile.dockerignore']) {
        cpSync(join(root, directory, file), join(fixture, directory, file));
      }
    }
    for (const directory of readdirSync(join(root, 'packages'))) {
      mkdirSync(join(fixture, 'packages', directory), { recursive: true });
      cpSync(
        join(root, 'packages', directory, 'package.json'),
        join(fixture, 'packages', directory, 'package.json'),
      );
    }
    const ignore = join(fixture, 'backend/Dockerfile.dockerignore');
    writeFileSync(ignore, readFileSync(ignore, 'utf8').replace('!packages/workload-auth/**', ''));
    assert.throws(() => checkDockerWorkspaces(fixture), /excludes @zglosto\/workload-auth/u);
  } finally {
    rmSync(fixture, { recursive: true, force: true });
  }
});

test('production refuses distributed local-only rate limits and accepts Redis profiles', () => {
  assert.throws(() => checkClusterProduction(render('kubernetes')), /multiple replicas require/u);
  for (const profile of [
    'kubernetes-redis-local',
    'kubernetes-redis-external',
    'k3s-redis-local',
    'k3s-redis-external',
  ]) {
    checkClusterProduction(render(profile));
  }
  assert.throws(
    () =>
      checkClusterProduction(
        render('kubernetes-redis-local').replace(
          'ingressClassName: traefik',
          'ingressClassName: nginx',
        ),
      ),
    /retired/u,
  );
});

test('K3s profiles distinguish single-node operation from recoverable HA storage', () => {
  const single = render('k3s-single-node');
  checkClusterProduction(single);
  assert.doesNotMatch(
    single,
    /^kind: (ScaledObject|TriggerAuthentication|InterceptorRoute|HorizontalPodAutoscaler)$/mu,
  );
  assert.match(single, /LLM_GATEWAY_URL: https:\/\/llm-gateway:8130/u);
  assert.match(single, /LLM_GATEWAY_SERVER_NAME: llm-gateway\n/u);
  assert.doesNotMatch(single, /externalName: .*keda/u);
  const ha = render('k3s-ha');
  checkClusterProduction(ha, true);
  assert.throws(
    () =>
      checkClusterProduction(
        ha.replaceAll('storageClassName: zglosto-ha', 'storageClassName: local-path'),
        true,
      ),
    /replicated/u,
  );
  assert.throws(
    () =>
      checkClusterProduction(
        ha.replaceAll('whenUnsatisfiable: DoNotSchedule', 'whenUnsatisfiable: ScheduleAnyway'),
        true,
      ),
    /strict spreading/u,
  );
});

const dockerMock = `#!${process.execPath}
const fs = require('node:fs');
const args = process.argv.slice(2);
fs.appendFileSync(process.env.MOCK_LOG, JSON.stringify(args)+'\\n');
const commands = ['config','ps','stop','start','run','exec','up'];
const position = args.findIndex(arg => commands.includes(arg));
const command = args[position];
const tail = args.slice(position+1);
let stopped = new Set(JSON.parse(fs.readFileSync(process.env.MOCK_STATE,'utf8')));
if (args[0] === 'inspect') {
  const id = args.at(-1);
  const service = id.replace(/^id-/, '').replace(/-[12]$/, '');
  if (args[2].includes('ExitCode')) {
    console.log(process.env.MOCK_FORCE_KILL && id.includes(process.env.MOCK_FORCE_KILL) ? 137 : 0);
  } else if (process.env.MOCK_RESTARTING === id) {
    console.log('restarting');
  } else {
    console.log(stopped.has(service) || stopped.has(id) ? 'exited' : 'running');
  }
  process.exit(0);
}
if (command === 'config') {
  if (tail.includes('--environment')) {
    for (const name of ['COMPOSE_FILE','COMPOSE_PATH_SEPARATOR']) {
      if (process.env[name]) console.log(name+'='+process.env[name]);
    }
  } else if (process.env.MOCK_FAIL === 'overlay' && args.some(arg => arg.endsWith('storage.operations.yml'))) {
    process.exit(19);
  }
} else if (command === 'ps') {
  const service = tail.at(-1);
  if (process.env.MOCK_PS_FAIL === service) process.exit(23);
  console.log('id-'+service+'-1');
  if (service === 'media_worker') console.log('id-media_worker-2');
} else if (command === 'stop') {
  stopped.add(tail.at(-1));
} else if (command === 'start') {
  if (args[0] === 'start') {
    for (const id of tail) {
      stopped.delete(id);
      stopped.delete(id.replace(/^id-/, '').replace(/-[12]$/, ''));
    }
  } else {
    stopped.delete(tail.at(-1));
    if (tail.at(-1) === 'media_worker') stopped.delete('id-media_worker-2');
  }
} else if (command === 'up') {
  throw Error('Must preserve existing replicas with start');
} else {
  for (const writer of ['nginx','authorization','backend','media_worker']) {
    if (!stopped.has(writer)) throw Error('Writer remains active: '+writer);
  }
  if (args.some(arg => arg.includes('audit-cli'))) {
    console.log('{}');
    if (process.env.MOCK_FAIL === 'audit') process.exit(Number(process.env.MOCK_AUDIT_EXIT ?? 2));
  } else if (args.at(-1) === 'backup') {
    if (process.env.MOCK_FAIL === 'archive') process.exit(1);
    console.log('object archive');
  } else if (args.some(arg => arg.includes('pg_dump'))) {
    console.log('database archive');
  } else if (args.some(arg => arg.includes('pg_restore'))) {
    if (fs.readFileSync(0, 'utf8') !== 'database archive\\n') throw Error('Wrong database archive');
  } else if (args.at(-1) === 'restore') {
    if (fs.readFileSync(0, 'utf8') !== 'object archive\\n') throw Error('Wrong object archive');
  }
}
fs.writeFileSync(process.env.MOCK_STATE,JSON.stringify([...stopped]));
`;

function maintenanceFixture() {
  const directory = mkdtempSync(join(tmpdir(), 'zglosto-maintenance-'));
  const bin = join(directory, 'bin');
  mkdirSync(bin);
  writeFileSync(join(bin, 'docker'), dockerMock, { mode: 0o755 });
  const state = join(directory, 'state.json');
  const log = join(directory, 'commands.jsonl');
  writeFileSync(state, '[]');
  const environment = {
    ...process.env,
    PATH: `${bin}:${process.env.PATH}`,
    MOCK_STATE: state,
    MOCK_LOG: log,
    ZGLOSTO_BACKUP_AGE_RECIPIENT_FILE: '',
    ZGLOSTO_BACKUP_AGE_IDENTITY_FILE: '',
  };
  const run = (script: string, backup: string, overrides = {}, options: string[] = []) =>
    spawnSync('bash', [join(root, 'scripts', script), backup, ...options], {
      cwd: root,
      env: { ...environment, ...overrides },
      encoding: 'utf8',
      timeout: 15_000,
    });
  return { directory, state, log, run };
}

test('a failed pgBackRest repository does not stop the backup of the other one', () => {
  const directory = mkdtempSync(join(tmpdir(), 'zglosto-pgbackrest-'));
  try {
    const log = join(directory, 'repos.log');
    const runtimeEnvironment = join(directory, 'runtime.env');
    const script = join(directory, 'backup.sh');
    const source = readFileSync(join(root, 'database/run_pgbackrest_backup.sh'), 'utf8');
    assert.ok(source.includes('/run/pgbackrest-runtime.env'));
    writeFileSync(script, source.replace('/run/pgbackrest-runtime.env', runtimeEnvironment));
    writeFileSync(
      join(directory, 'pgbackrest'),
      `#!/usr/bin/env bash
for argument in "$@"; do
  case "$argument" in
    --repo=*)
      printf '%s\\n' "\${argument#--repo=}" >> "$MOCK_LOG"
      [ "\${argument#--repo=}" != "$MOCK_FAILED_REPO" ] || exit 47
      ;;
  esac
done
`,
      { mode: 0o755 },
    );
    writeFileSync(
      runtimeEnvironment,
      'PGBACKREST_PG_PORT=5432\nPGBACKREST_PG_USER=postgres\nPGBACKREST_REPO2_ENABLED=1\n',
    );
    for (const failedRepo of ['none', '1', '2']) {
      writeFileSync(log, '');
      const result = spawnSync('bash', [script, 'full'], {
        env: {
          ...process.env,
          PATH: `${directory}:${process.env.PATH}`,
          MOCK_FAILED_REPO: failedRepo,
          MOCK_LOG: log,
        },
        encoding: 'utf8',
      });
      assert.equal(readFileSync(log, 'utf8'), '1\n2\n', result.stderr);
      assert.equal(result.status, failedRepo === 'none' ? 0 : 1);
      assert.equal(
        result.stderr,
        failedRepo === 'none' ? '' : `pgBackRest full backup to repo${failedRepo} failed\n`,
      );
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('database startup accepts only positive repo2 retention', () => {
  const directory = mkdtempSync(join(tmpdir(), 'zglosto-start-db-'));
  try {
    const script = join(directory, 'start_db.sh');
    writeFileSync(
      script,
      readFileSync(join(root, 'database/start_db.sh'), 'utf8')
        .replaceAll('/run/', `${directory}/run/`)
        .replaceAll('/var/lib/', `${directory}/lib/`),
    );
    const secret = join(directory, 'secret');
    writeFileSync(secret, 'value');
    // Only root in the container can install files as postgres, so the fake keeps the paths.
    writeFileSync(
      join(directory, 'install'),
      `#!/usr/bin/env bash
if [ "$1" = '-d' ]; then mkdir -p "\${@: -1}"; else : > "\${@: -1}"; fi
`,
      { mode: 0o755 },
    );
    // Ends the script right after it writes the repo2 configuration.
    writeFileSync(join(directory, 'chown'), '#!/usr/bin/env bash\nexit 42\n', { mode: 0o755 });
    const start = (full: string, diff: string) =>
      spawnSync('bash', [script, 'postgres'], {
        env: {
          PATH: `${directory}:${process.env.PATH}`,
          ZGLOSTO_PGBACKREST_REPO2_S3_BUCKET: 'backup',
          ZGLOSTO_PGBACKREST_REPO2_S3_ENDPOINT: 's3.example.test',
          ZGLOSTO_PGBACKREST_REPO2_S3_KEY_FILE: secret,
          ZGLOSTO_PGBACKREST_REPO2_S3_KEY_SECRET_FILE: secret,
          ZGLOSTO_PGBACKREST_REPO2_RETENTION_FULL: full,
          ZGLOSTO_PGBACKREST_REPO2_RETENTION_DIFF: diff,
        },
        encoding: 'utf8',
      });
    for (const invalid of ['0', '00', '-1', '1x']) {
      const full = start(invalid, '14');
      assert.equal(full.status, 78, full.stderr);
      assert.match(full.stderr, /RETENTION_FULL must be a positive integer/);
      const diff = start('4', invalid);
      assert.equal(diff.status, 78, diff.stderr);
      assert.match(diff.stderr, /RETENTION_DIFF must be a positive integer/);
    }
    const valid = start('10', '1');
    assert.equal(valid.status, 42, valid.stderr);
    assert.match(
      readFileSync(join(directory, 'run/postgresql/pgbackrest.d/repo2-s3.conf'), 'utf8'),
      /repo2-retention-full=10\nrepo2-retention-diff=1\n/,
    );
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('backup/restore quiesce all writers, preserve replicas and verify before serving traffic', () => {
  const fixture = maintenanceFixture();
  try {
    const backup = join(fixture.directory, 'backup');
    let result = fixture.run('backup-compose.sh', backup);
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(readFileSync(fixture.state, 'utf8')), []);
    result = fixture.run('restore-compose.sh', backup);
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(readFileSync(fixture.state, 'utf8')), []);
    const commands = readFileSync(fixture.log, 'utf8')
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line) as string[]);
    assert.equal(commands.at(-1)?.at(-1), 'nginx');
    assert.ok(commands.some((command) => command.includes('id-media_worker-2')));
  } finally {
    rmSync(fixture.directory, { recursive: true, force: true });
  }
});

test(
  'hybrid age backups restore and reject tampering before stopping writers',
  {
    skip:
      spawnSync('age', ['--version']).status !== 0 || spawnSync('age-keygen', ['-pq']).status !== 0,
  },
  () => {
    const fixture = maintenanceFixture();
    try {
      const backup = join(fixture.directory, 'backup');
      const identity = join(fixture.directory, 'identity');
      const recipient = join(fixture.directory, 'recipient');
      execFileSync('age-keygen', ['-pq', '-o', identity], { stdio: 'ignore' });
      writeFileSync(recipient, execFileSync('age-keygen', ['-y', identity]));

      const saved = fixture.run('backup-compose.sh', backup, {
        ZGLOSTO_BACKUP_AGE_RECIPIENT_FILE: recipient,
        MOCK_FAIL: 'audit',
        MOCK_AUDIT_EXIT: '2',
      });
      assert.equal(saved.status, 0, saved.stderr);
      assert.match(saved.stderr, /WARNING: .*object-storage-audit\.json\.age/u);
      assert.deepEqual(readdirSync(backup).sort(), [
        'SHA256SUMS.age',
        'database.dump.age',
        'metadata.txt.age',
        'object-storage-audit.json.age',
        'object-storage.ndjson.gz.age',
      ]);
      assert.equal(
        execFileSync(
          'age',
          ['--decrypt', '--identity', identity, join(backup, 'database.dump.age')],
          {
            encoding: 'utf8',
          },
        ),
        'database archive\n',
      );

      const restore = { ZGLOSTO_BACKUP_AGE_IDENTITY_FILE: identity };
      const recovered = fixture.run('restore-compose.sh', backup, restore);
      assert.equal(recovered.status, 0, recovered.stderr);

      const auditFailed = fixture.run('restore-compose.sh', backup, {
        ...restore,
        MOCK_FAIL: 'audit',
        MOCK_AUDIT_EXIT: '2',
      });
      assert.equal(auditFailed.status, 2, auditFailed.stderr);
      assert.match(auditFailed.stderr, /Post-restore Object Storage audit report:\n\{\}/u);
      assert.deepEqual(readdirSync(backup).sort(), [
        'SHA256SUMS.age',
        'database.dump.age',
        'metadata.txt.age',
        'object-storage-audit.json.age',
        'object-storage.ndjson.gz.age',
      ]);

      const commands = readFileSync(fixture.log, 'utf8');
      writeFileSync(join(backup, 'database.dump.age'), 'corrupted');
      const corrupted = fixture.run('restore-compose.sh', backup, restore);
      assert.equal(corrupted.status, 65, corrupted.stderr);
      assert.equal(readFileSync(fixture.log, 'utf8'), commands);
    } finally {
      rmSync(fixture.directory, { recursive: true, force: true });
    }
  },
);

test('encrypted restore surfaces post-restore audit failures and rejects unreadable keys early', () => {
  const fixture = maintenanceFixture();
  try {
    const bin = join(fixture.directory, 'bin');
    const stagingRoot = join(fixture.directory, 'staging');
    mkdirSync(stagingRoot, { mode: 0o700 });
    writeFileSync(
      join(bin, 'age'),
      `#!/usr/bin/env bash
set -euo pipefail
if [ "$1" = "--encrypt" ]; then
  printf 'MOCKAGE:%s\\n' "$3"
  cat
elif [ "$1" = "--decrypt" ]; then
  identity=$(cat -- "$3")
  file=$4
  IFS= read -r header < "$file"
  [ "$header" = "MOCKAGE:$identity" ] || { printf 'age: no identity matched\\n' >&2; exit 1; }
  tail -n +2 "$file"
else
  exit 2
fi
`,
      { mode: 0o755 },
    );

    const backup = join(fixture.directory, 'backup');
    const recipient = join(fixture.directory, 'recipient');
    const wrongIdentity = join(fixture.directory, 'wrong-identity');
    const pqKey = 'age1pq1qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq';
    writeFileSync(recipient, `${pqKey}\n`, { mode: 0o600 });
    writeFileSync(wrongIdentity, 'age1pq1differentkey\n', { mode: 0o600 });

    const missingRecipient = fixture.run('backup-compose.sh', join(fixture.directory, 'nope'), {
      ZGLOSTO_BACKUP_AGE_RECIPIENT_FILE: join(fixture.directory, 'missing-recipient'),
    });
    assert.equal(missingRecipient.status, 65, missingRecipient.stderr);
    assert.equal(existsSync(fixture.log), false);

    const saved = fixture.run('backup-compose.sh', backup, {
      ZGLOSTO_BACKUP_AGE_RECIPIENT_FILE: recipient,
    });
    assert.equal(saved.status, 0, saved.stderr);

    const commandsAfterBackup = readFileSync(fixture.log, 'utf8');
    const missingIdentity = fixture.run('restore-compose.sh', backup, {
      ZGLOSTO_BACKUP_AGE_IDENTITY_FILE: join(fixture.directory, 'missing-identity'),
      ZGLOSTO_BACKUP_RESTORE_STAGING_ROOT: stagingRoot,
    });
    assert.equal(missingIdentity.status, 65, missingIdentity.stderr);
    assert.equal(readFileSync(fixture.log, 'utf8'), commandsAfterBackup);
    assert.deepEqual(readdirSync(stagingRoot), []);

    const badIdentity = fixture.run('restore-compose.sh', backup, {
      ZGLOSTO_BACKUP_AGE_IDENTITY_FILE: wrongIdentity,
      ZGLOSTO_BACKUP_RESTORE_STAGING_ROOT: stagingRoot,
    });
    assert.notEqual(badIdentity.status, 0);
    assert.equal(readFileSync(fixture.log, 'utf8'), commandsAfterBackup);
    assert.deepEqual(readdirSync(stagingRoot), []);

    const auditFailed = fixture.run('restore-compose.sh', backup, {
      ZGLOSTO_BACKUP_AGE_IDENTITY_FILE: recipient,
      ZGLOSTO_BACKUP_RESTORE_STAGING_ROOT: stagingRoot,
      MOCK_FAIL: 'audit',
      MOCK_AUDIT_EXIT: '2',
    });
    assert.equal(auditFailed.status, 2, auditFailed.stderr);
    assert.match(auditFailed.stderr, /Post-restore Object Storage audit report:\n\{\}/u);
    assert.deepEqual(readdirSync(stagingRoot), []);
    assert.equal(existsSync(join(backup, 'post-restore-object-storage-audit.json')), false);

    const recovered = fixture.run('restore-compose.sh', backup, {
      ZGLOSTO_BACKUP_AGE_IDENTITY_FILE: recipient,
      ZGLOSTO_BACKUP_RESTORE_STAGING_ROOT: stagingRoot,
    });
    assert.equal(recovered.status, 0, recovered.stderr);
    assert.deepEqual(readdirSync(stagingRoot), []);
  } finally {
    rmSync(fixture.directory, { recursive: true, force: true });
  }
});

test('public edge probe rejects ambiguous PQC flag and invalid upload origins', () => {
  const probeScript = join(root, 'scripts', 'phase12-public-edge-test.ts');
  const invalidFlag = spawnSync('bun', [probeScript], {
    cwd: root,
    env: {
      ...process.env,
      PHASE12_PUBLIC_BASE_URL: 'https://zglosto.example.invalid',
      PHASE12_REQUIRE_PQC: 'true',
      PHASE12_UPLOAD_ORIGIN: '',
    },
    encoding: 'utf8',
    timeout: 10_000,
  });
  assert.notEqual(invalidFlag.status, 0);
  assert.match(invalidFlag.stderr, /PHASE12_REQUIRE_PQC must be 0 or 1/u);

  const invalidUpload = spawnSync('bun', [probeScript], {
    cwd: root,
    env: {
      ...process.env,
      PHASE12_PUBLIC_BASE_URL: 'https://zglosto.example.invalid',
      PHASE12_REQUIRE_PQC: '0',
      PHASE12_UPLOAD_ORIGIN: 'https://uploads.example.invalid/bucket',
    },
    encoding: 'utf8',
    timeout: 10_000,
  });
  assert.notEqual(invalidUpload.status, 0);
  assert.match(invalidUpload.stderr, /PHASE12_UPLOAD_ORIGIN must be an https origin/u);

  const invalidOrigin = spawnSync('bun', [probeScript], {
    cwd: root,
    env: {
      ...process.env,
      PHASE12_PUBLIC_BASE_URL: 'https://zglosto.example.invalid',
      PHASE12_ORIGIN_BASE_URL: 'http://origin.example.invalid',
      PHASE12_REQUIRE_PQC: '0',
    },
    encoding: 'utf8',
    timeout: 10_000,
  });
  assert.notEqual(invalidOrigin.status, 0);
  assert.match(invalidOrigin.stderr, /PHASE12_ORIGIN_BASE_URL must use https/u);

  for (const badPort of ['70000', '443.5']) {
    const invalidOriginPort = spawnSync('bun', [probeScript], {
      cwd: root,
      env: {
        ...process.env,
        PHASE12_PUBLIC_BASE_URL: 'https://zglosto.example.invalid',
        PHASE12_ORIGIN_PORT: badPort,
        PHASE12_REQUIRE_PQC: '0',
      },
      encoding: 'utf8',
      timeout: 10_000,
    });
    assert.notEqual(invalidOriginPort.status, 0);
    assert.match(invalidOriginPort.stderr, /PHASE12_ORIGIN_PORT must be an integer/u);
  }
});

test('backup failure resumes services; failed restore leaves writers stopped', () => {
  const fixture = maintenanceFixture();
  try {
    let result = fixture.run('backup-compose.sh', join(fixture.directory, 'failed'), {
      MOCK_FAIL: 'archive',
    });
    assert.notEqual(result.status, 0);
    assert.deepEqual(JSON.parse(readFileSync(fixture.state, 'utf8')), []);
    const backup = join(fixture.directory, 'backup');
    result = fixture.run('backup-compose.sh', backup);
    assert.equal(result.status, 0, result.stderr);
    result = fixture.run('restore-compose.sh', backup, { MOCK_FAIL: 'audit' });
    assert.notEqual(result.status, 0);
    const stopped = JSON.parse(readFileSync(fixture.state, 'utf8')) as string[];
    for (const writer of ['nginx', 'authorization', 'backend', 'media_worker'])
      assert.ok(stopped.includes(writer));
  } finally {
    rmSync(fixture.directory, { recursive: true, force: true });
  }
});

test('maintenance rejects restarting writers before it stops any service', () => {
  const fixture = maintenanceFixture();
  try {
    const result = fixture.run('backup-compose.sh', join(fixture.directory, 'backup'), {
      MOCK_RESTARTING: 'id-media_worker-1',
    });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /restarting/u);
    assert.doesNotMatch(readFileSync(fixture.log, 'utf8'), /"(?:stop|run|exec)"/u);
  } finally {
    rmSync(fixture.directory, { recursive: true, force: true });
  }
});

test('maintenance resumes only the originally running worker replica', () => {
  const fixture = maintenanceFixture();
  try {
    const stopped = ['id-media_worker-2'];
    writeFileSync(fixture.state, JSON.stringify(stopped));
    const result = fixture.run('backup-compose.sh', join(fixture.directory, 'backup'));
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(readFileSync(fixture.state, 'utf8')), stopped);
    assert.match(readFileSync(fixture.log, 'utf8'), /\["start","id-media_worker-1"\]/u);
  } finally {
    rmSync(fixture.directory, { recursive: true, force: true });
  }
});

test('a forced worker termination prevents snapshot creation', () => {
  const fixture = maintenanceFixture();
  try {
    const result = fixture.run('backup-compose.sh', join(fixture.directory, 'backup'), {
      MOCK_FORCE_KILL: 'media_worker',
    });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /SIGKILL/u);
    assert.doesNotMatch(readFileSync(fixture.log, 'utf8'), /pg_dump/u);
  } finally {
    rmSync(fixture.directory, { recursive: true, force: true });
  }
});

test('maintenance does not start application services that were already stopped', () => {
  const fixture = maintenanceFixture();
  try {
    const writers = ['nginx', 'authorization', 'backend', 'media_worker'];
    writeFileSync(fixture.state, JSON.stringify(writers));
    const backup = join(fixture.directory, 'backup');
    const result = fixture.run('backup-compose.sh', backup);
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(readFileSync(fixture.state, 'utf8')), writers);
    const restored = fixture.run('restore-compose.sh', backup);
    assert.equal(restored.status, 0, restored.stderr);
    assert.deepEqual(JSON.parse(readFileSync(fixture.state, 'utf8')), writers);
  } finally {
    rmSync(fixture.directory, { recursive: true, force: true });
  }
});

test('control-plane backup couples snapshot, token and configuration and rejects token rotation', () => {
  const directory = realpathSync(mkdtempSync(join(tmpdir(), 'zglosto-k3s-backup-')));
  try {
    const bin = join(directory, 'bin');
    const data = join(directory, 'data');
    const config = join(directory, 'config');
    mkdirSync(bin);
    mkdirSync(join(data, 'server/db/etcd'), { recursive: true });
    mkdirSync(config);
    writeFileSync(join(data, 'server/token'), 'test-only-token');
    writeFileSync(join(config, 'config.yaml'), 'cluster-init: true\n');
    writeFileSync(
      join(bin, 'k3s'),
      `#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');
const args = process.argv.slice(2);
if (args[0] === '--version') { console.log('test-k3s'); process.exit(0); }
if (args[0] !== 'etcd-snapshot' || args[1] !== 'save') throw Error('Unexpected command');
const destination = args[args.indexOf('--etcd-snapshot-dir')+1];
fs.writeFileSync(path.join(destination,'snapshot.db'),'test-snapshot');
if (process.env.MOCK_ROTATE_TOKEN) fs.writeFileSync(path.join(process.env.K3S_DATA_DIR,'server/token'),'rotated');
`,
      { mode: 0o755 },
    );
    const service = join(directory, 'k3s.service');
    const serviceEnv = join(directory, 'k3s.service.env');
    writeFileSync(service, '[Service]\nExecStart=/usr/local/bin/k3s server\n');
    writeFileSync(serviceEnv, 'K3S_NODE_NAME=test\n');
    mkdirSync(`${service}.d`);
    writeFileSync(join(`${service}.d`, 'override.conf'), '[Service]\nLimitNOFILE=1048576\n');
    const run = (name: string, rotate = false) =>
      spawnSync(
        'bash',
        [join(root, 'scripts/backup-k3s-control-plane.sh'), join(directory, name)],
        {
          env: {
            ...process.env,
            PATH: `${bin}:${process.env.PATH}`,
            K3S_DATA_DIR: data,
            K3S_CONFIG_DIR: config,
            K3S_SERVICE_FILE: service,
            K3S_SERVICE_ENV_FILE: serviceEnv,
            ...(rotate ? { MOCK_ROTATE_TOKEN: '1' } : {}),
          },
          encoding: 'utf8',
          timeout: 10_000,
        },
      );
    const result = run('complete');
    assert.equal(result.status, 0, result.stderr);
    const manifest = readFileSync(join(directory, 'complete/SHA256SUMS'), 'utf8');
    for (const file of [
      'server-token',
      'snapshots/snapshot.db',
      'config/config.yaml',
      'service/k3s.service',
      'service/k3s.service.env',
      'service/drop-ins/override.conf',
      'version.txt',
    ]) {
      assert.ok(manifest.includes(file));
    }
    assert.notEqual(run('complete').status, 0);
    const outside = join(directory, 'outside');
    mkdirSync(outside);
    symlinkSync(outside, join(directory, 'linked'));
    symlinkSync(join(directory, 'absent'), join(directory, 'dangling'));
    assert.notEqual(run('linked').status, 0);
    assert.notEqual(run('dangling').status, 0);
    writeFileSync(
      join(bin, 'mkdir'),
      `#!/usr/bin/env node
const fs = require('node:fs');
const cp = require('node:child_process');
const path = require('node:path');
const args = process.argv.slice(2);
const destination = args.at(-1);
if (destination.endsWith('/raced')) fs.symlinkSync(path.join(path.dirname(destination), 'outside'), destination);
const result = cp.spawnSync('/bin/mkdir', args, { stdio: 'inherit' });
process.exit(result.status ?? 1);
`,
      { mode: 0o755 },
    );
    assert.notEqual(run('raced').status, 0);
    assert.deepEqual(readdirSync(outside), []);
    assert.equal(existsSync(join(directory, 'absent')), false);
    const writable = join(directory, 'writable');
    mkdirSync(writable);
    chmodSync(writable, 0o777);
    mkdirSync(join(writable, 'private'), { mode: 0o700 });
    assert.notEqual(run('writable/backup').status, 0);
    assert.notEqual(run('writable/private/backup').status, 0);
    assert.equal(existsSync(join(writable, 'backup')), false);
    assert.equal(existsSync(join(writable, 'private/backup')), false);
    rmSync(join(config, 'config.yaml'));
    assert.notEqual(run('missing-config').status, 0);
    assert.equal(existsSync(join(directory, 'missing-config')), false);
    writeFileSync(join(config, 'config.yaml'), 'cluster-init: true\n');
    rmSync(serviceEnv);
    assert.notEqual(run('missing-service-env').status, 0);
    assert.equal(existsSync(join(directory, 'missing-service-env')), false);
    writeFileSync(serviceEnv, 'K3S_NODE_NAME=test\n');
    const failed = run('rotated', true);
    assert.notEqual(failed.status, 0);
    assert.match(failed.stderr, /token changed/u);
    assert.equal(existsSync(join(directory, 'rotated/SHA256SUMS')), false);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('Longhorn accepts either YAML string quote style but rejects invalid replica counts', () => {
  const ha = render('k3s-ha');
  const replicas = /^  numberOfReplicas: .+$/mu;
  for (const value of ['"3"', "'3'"])
    checkClusterProduction(ha.replace(replicas, `  numberOfReplicas: ${value}`), true);
  for (const value of ['3', '"2"', "'2'", String.fromCharCode(34, 51, 39)]) {
    assert.throws(
      () => checkClusterProduction(ha.replace(replicas, `  numberOfReplicas: ${value}`), true),
      /three Longhorn replicas/u,
    );
  }
});

test('HA storage keeps Longhorn LUKS2 encryption with node-side key Secrets only', () => {
  const ha = render('k3s-ha');
  checkClusterProduction(ha, true);
  for (const broken of [
    ha.replace(/^  encrypted: .+$/mu, "  encrypted: 'false'"),
    ha.replace(/^  csi\.storage\.k8s\.io\/node-stage-secret-name: .+\n/mu, ''),
    ha.replace(
      /^  encrypted: .+$/mu,
      "  encrypted: 'true'\n  csi.storage.k8s.io/provisioner-secret-name: zglosto-volume-crypto",
    ),
  ]) {
    assert.throws(() => checkClusterProduction(broken, true), /LUKS2 encryption/u);
  }
});

test('volume encryption contract proves block devices and bound PVs, not class names', () => {
  const lsblk = (types: string[]) =>
    JSON.stringify({
      blockdevices: [
        types.reduceRight<Record<string, unknown> | undefined>(
          (child, type, index) => ({
            name: `dev${index}`,
            type,
            ...(child ? { children: [child] } : {}),
          }),
          undefined,
        ),
      ],
    });
  assert.deepEqual(cryptMappings(lsblk(['lvm', 'crypt', 'part', 'disk'])), ['dev1']);
  assert.deepEqual(cryptMappings(lsblk(['crypt', 'lvm', 'part', 'disk'])), ['dev0']);
  assert.deepEqual(cryptMappings(lsblk(['part', 'disk'])), []);
  // Mixed LVM (one encrypted PV, one plaintext PV) must fail closed.
  assert.deepEqual(
    cryptMappings(
      JSON.stringify({
        blockdevices: [
          {
            name: 'vg-data',
            type: 'lvm',
            children: [
              { name: 'crypt0', type: 'crypt', children: [{ name: 'sda1', type: 'part' }] },
              { name: 'sdb1', type: 'part', children: [{ name: 'sdb', type: 'disk' }] },
            ],
          },
        ],
      }),
    ),
    [],
  );
  // Multi-branch LVM where every backing PV is encrypted returns every crypt mapping.
  assert.deepEqual(
    cryptMappings(
      JSON.stringify({
        blockdevices: [
          {
            name: 'vg-data',
            type: 'lvm',
            children: [
              { name: 'crypt0', type: 'crypt', children: [{ name: 'sda1', type: 'part' }] },
              { name: 'crypt1', type: 'crypt', children: [{ name: 'sdb1', type: 'part' }] },
            ],
          },
        ],
      }),
    ),
    ['crypt0', 'crypt1'],
  );

  assert.deepEqual(resolveFilesystemSources('ext4', '/dev/mapper/crypt0'), ['/dev/mapper/crypt0']);
  assert.deepEqual(
    resolveFilesystemSources(
      'btrfs',
      '/dev/mapper/cryptA[/@]',
      '/dev/mapper/cryptA[/@]\n/dev/sdb\n',
    ),
    ['/dev/mapper/cryptA', '/dev/sdb'],
  );
  assert.throws(() => resolveFilesystemSources('btrfs', '/dev/mapper/cryptA', ''), /SOURCES/u);
  assert.throws(() => resolveFilesystemSources('zfs', 'tank/pg'), /unsupported filesystem/u);
  assert.doesNotThrow(() => assertLocalDockerEndpoint('unix:///var/run/docker.sock'));
  assert.throws(() => assertLocalDockerEndpoint('ssh://root@prod.example'), /non-local Docker/u);
  assert.throws(() => assertLocalDockerEndpoint('tcp://10.0.0.5:2376'), /non-local Docker/u);

  const status = (type: string, keysize: number) =>
    parseCryptStatus(
      `/dev/mapper/data is active.\n  type:    ${type}\n  cipher:  aes-xts-plain64\n  keysize: ${keysize} bits\n`,
    );
  assert.deepEqual(cryptStatusProblems(status('LUKS2', 512)), []);
  assert.match(cryptStatusProblems(status('LUKS2', 256)).join(), /256 bits < 512/u);
  assert.match(cryptStatusProblems(status('LUKS1', 512)).join(), /LUKS1 != LUKS2/u);

  const claim = (name: string, volumeName: string) => ({
    metadata: { name },
    spec: { volumeName },
    status: { phase: 'Bound' },
  });
  const longhornPv = (name: string, encrypted: string, secret = true) => ({
    metadata: { name },
    spec: {
      storageClassName: 'zglosto-ha',
      csi: {
        driver: 'driver.longhorn.io',
        volumeHandle: name,
        volumeAttributes: { encrypted },
        ...(secret ? { nodeStageSecretRef: { name: 'zglosto-volume-crypto' } } : {}),
      },
    },
  });
  const classes = {
    items: [
      {
        metadata: { name: 'zglosto-ha' },
        provisioner: 'driver.longhorn.io',
        parameters: { encrypted: 'true' },
      },
      { metadata: { name: 'encrypted-looking' }, provisioner: 'example.com/csi' },
      { metadata: { name: 'local-path' }, provisioner: 'rancher.io/local-path' },
    ],
  };
  const findings = evaluateClusterVolumes(
    {
      items: [
        claim('postgres-data-database-0', 'pv-a'),
        claim('rustfs-data-rustfs-0', 'pv-b'),
        claim('pgbackrest-data-database-0', 'pv-ignored'),
        claim('postgres-data-database-1', 'pv-c'),
        claim('postgres-data-database-2', 'pv-d'),
        claim('postgres-data-database-3', 'pv-e'),
      ],
    },
    {
      items: [
        longhornPv('pv-a', 'true'),
        // The SC says encrypted, but this PV was provisioned before the change.
        longhornPv('pv-b', 'false'),
        longhornPv('pv-c', 'true', false),
        {
          metadata: { name: 'pv-d' },
          spec: { storageClassName: 'encrypted-looking', csi: { driver: 'example.com/csi' } },
        },
        {
          metadata: { name: 'pv-e' },
          spec: {
            storageClassName: 'local-path',
            hostPath: { path: '/var/lib/rancher/k3s/storage/pv-e' },
            nodeAffinity: {
              required: { nodeSelectorTerms: [{ matchExpressions: [{ values: ['node-1'] }] }] },
            },
          },
        },
      ],
    },
    classes,
  );
  assert.deepEqual(
    findings.map(({ claim: name, ok }) => [name, ok]),
    [
      ['postgres-data-database-0', false],
      ['rustfs-data-rustfs-0', false],
      ['postgres-data-database-1', false],
      ['postgres-data-database-2', false],
      ['postgres-data-database-3', false],
    ],
  );
  assert.match(findings[0]?.reason ?? '', /node-side host attestation required/u);
  assert.deepEqual(findings[0]?.hostCheck?.path, '/dev/mapper/pv-a');
  assert.deepEqual(findings[4]?.hostCheck, {
    node: 'node-1',
    path: '/var/lib/rancher/k3s/storage/pv-e',
  });
  assert.match(findings[3]?.reason ?? '', /not covered/u);
});

test('failed restore audits stop temporary PgBouncer and preserve the original failure code', () => {
  for (const code of [1, 2]) {
    const fixture = maintenanceFixture();
    try {
      const backup = join(fixture.directory, 'backup');
      const saved = fixture.run('backup-compose.sh', backup);
      assert.equal(saved.status, 0, saved.stderr);
      writeFileSync(fixture.state, JSON.stringify(['pgbouncer']));
      const restored = fixture.run('restore-compose.sh', backup, {
        MOCK_FAIL: 'audit',
        MOCK_AUDIT_EXIT: String(code),
      });
      assert.equal(restored.status, code, restored.stderr);
      const stopped = JSON.parse(readFileSync(fixture.state, 'utf8')) as string[];
      for (const service of ['pgbouncer', 'nginx', 'authorization', 'backend', 'media_worker'])
        assert.ok(stopped.includes(service));
    } finally {
      rmSync(fixture.directory, { recursive: true, force: true });
    }
  }
});

test('Compose backups reject existing, linked and shared destinations before Docker runs', () => {
  const fixture = maintenanceFixture();
  try {
    const existing = join(fixture.directory, 'existing');
    mkdirSync(existing, { mode: 0o755 });
    const linked = join(fixture.directory, 'linked');
    symlinkSync(existing, linked);
    const shared = join(fixture.directory, 'shared');
    mkdirSync(shared);
    chmodSync(shared, 0o777);
    for (const destination of [existing, linked, join(shared, 'backup')]) {
      const result = fixture.run('backup-compose.sh', destination);
      assert.notEqual(result.status, 0);
      assert.equal(existsSync(fixture.log), false);
    }
    const destination = join(fixture.directory, 'private-backup');
    const result = fixture.run('backup-compose.sh', destination);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(statSync(destination).mode & 0o777, 0o700);
  } finally {
    rmSync(fixture.directory, { recursive: true, force: true });
  }
});

test('edge access logs omit signed-upload and auth-callback query credentials', () => {
  const configuration = readFileSync(join(root, 'nginx/nginx-main.conf'), 'utf8');
  const format = configuration.match(/log_format main[\s\S]*?;/u)?.[0];
  assert.ok(format);
  assert.match(format, /\$uri\b/u);
  assert.doesNotMatch(format, /\$(?:request|request_uri|args|query_string|http_referer)\b/u);
});

test('backend runtime removes TypeScript platform binaries as well as the compiler package', () => {
  const dockerfile = readFileSync(join(root, 'backend/Dockerfile'), 'utf8');
  assert.match(dockerfile, /-path '\*\/@typescript\/typescript-\*'/u);
  assert.match(dockerfile, /verify-production-install/u);
});

test('gateway receives usable Redis mode and CA variables in both Compose profiles', () => {
  for (const mode of ['local', 'external']) {
    const rendered = execFileSync(
      'docker',
      [
        'compose',
        '--env-file',
        'tests/integration/integration.env',
        '-f',
        'docker-compose.no-rustfs.yml',
        '-f',
        `docker-compose.redis.${mode}.yml`,
        'config',
        '--format',
        'json',
      ],
      {
        cwd: root,
        encoding: 'utf8',
        env: {
          ...process.env,
          REDIS_ACL_FILE: 'tests/fixtures/redis/users.acl',
          REDIS_URL_SECRET_FILE: 'tests/fixtures/redis/url',
          RATE_LIMIT_HMAC_KEY_SECRET_FILE: 'tests/fixtures/redis/rate-limit-hmac',
          REDIS_TLS_CA_FILE: '.certs/database/ca.crt',
        },
      },
    );
    const gateway = JSON.parse(rendered).services.llm_gateway.environment;
    assert.equal(gateway.REDIS_MODE, mode);
    assert.equal(gateway.REDIS_URL_FILE, '/run/secrets/redis/url');
    assert.equal(gateway.REDIS_TLS_CA_PATH, mode === 'local' ? '' : '/run/secrets/redis/ca.crt');
  }
});

test('storage IAM bootstrap and runtime secrets remain separate in rendered profiles', () => {
  const rendered = render('k3s-rustfs');
  const documents = rendered.split(/^---\s*$/mu);
  const workload = (kind: string, name: string) =>
    documents.find(
      (document) => document.includes(`kind: ${kind}\n`) && document.includes(`  name: ${name}\n`),
    ) ?? '';
  const backend = workload('Deployment', 'backend');
  const worker = workload('Deployment', 'media-worker');
  const server = workload('StatefulSet', 'rustfs');
  const bootstrap = workload('Job', 'storage-provision');
  assert.match(server, /secretName: zglosto-rustfs-root/u);
  assert.doesNotMatch(server, /secretName: zglosto-object-storage-credentials/u);
  assert.match(worker, /secretName: zglosto-object-storage-worker-credentials/u);
  for (const runtime of [backend, worker]) {
    assert.doesNotMatch(runtime, /secretName: zglosto-rustfs-root/u);
    assert.doesNotMatch(runtime, /secretName: zglosto-object-storage-operations-credentials/u);
  }
  assert.match(bootstrap, /rustfs\/rc:v0\.1\.40@sha256:/u);
  assert.match(bootstrap, /automountServiceAccountToken: false/u);
  assert.match(bootstrap, /secretName: zglosto-object-storage-operations-credentials/u);
});

test('archive/audit one-off overlay selects operations credentials without exposing root', () => {
  const overlay = readFileSync(join(root, 'docker-compose.storage.operations.yml'), 'utf8');
  assert.match(overlay, /S3_ACCESS_KEY_ID_FILE: \/run\/secrets\/s3_operations_access_key_id/u);
  assert.doesNotMatch(overlay, /rustfs_root/u);
  const helper = readFileSync(join(root, 'scripts/lib/compose-maintenance.sh'), 'utf8');
  assert.match(helper, /operations_compose\+=\(--file "\$operations_file"\)/u);
  for (const file of ['backup-compose.sh', 'restore-compose.sh']) {
    const script = readFileSync(join(root, 'scripts', file), 'utf8');
    assert.match(script, /prepare_maintenance_compose "\$@"/u);
    assert.doesNotMatch(script, /"\$\{compose\[@\]\}" run.*backend/u);
  }
});

test('maintenance appends operations to default, environment and explicit Compose files', () => {
  const fixture = maintenanceFixture();
  const overlay = join(root, 'docker-compose.storage.operations.yml');
  const base = join(root, 'docker-compose.yml');
  try {
    for (const { environment, options, files } of [
      { environment: { COMPOSE_FILE: '' }, options: [], files: [base] },
      {
        environment: {
          COMPOSE_FILE: 'base.yml;override with spaces.yml',
          COMPOSE_PATH_SEPARATOR: ';',
        },
        options: ['--project-name', 'isolated'],
        files: ['base.yml', 'override with spaces.yml'],
      },
      {
        environment: { COMPOSE_FILE: 'ignored.yml' },
        options: ['--file=explicit.yml', '-f', 'last.yml'],
        files: ['--file=explicit.yml', '-f', 'last.yml'],
      },
    ]) {
      writeFileSync(fixture.log, '');
      const backup = join(fixture.directory, `backup-${files.length}-${options.length}`);
      const result = fixture.run('backup-compose.sh', backup, environment, options);
      assert.equal(result.status, 0, result.stderr);
      const commands = readFileSync(fixture.log, 'utf8')
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line) as string[]);
      const [baseConfig, operationsConfig] = commands.filter(
        (command) => command.includes('config') && command.includes('--quiet'),
      );
      assert.deepEqual(baseConfig, ['compose', ...options, 'config', '--quiet']);
      const operationsOptions = options[0]?.startsWith('--file=')
        ? options
        : [...options, ...files.flatMap((file) => ['--file', file])];
      assert.deepEqual(operationsConfig, [
        'compose',
        ...operationsOptions,
        '--file',
        overlay,
        'config',
        '--quiet',
      ]);
      assert.ok(commands.indexOf(operationsConfig!) < commands.findIndex((c) => c.includes('ps')));
      assert.ok(commands.filter((c) => c.includes('run')).every((c) => c.includes(overlay)));
      assert.ok(commands.filter((c) => c.includes('exec')).every((c) => !c.includes(overlay)));
    }
  } finally {
    rmSync(fixture.directory, { recursive: true, force: true });
  }
});

test('maintenance aborts before any stop or data operation when validation or compose ps fails', () => {
  const fixture = maintenanceFixture();
  try {
    const backup = join(fixture.directory, 'complete');
    const saved = fixture.run('backup-compose.sh', backup);
    assert.equal(saved.status, 0, saved.stderr);
    for (const script of ['backup-compose.sh', 'restore-compose.sh']) {
      for (const environment of [{ MOCK_FAIL: 'overlay' }, { MOCK_PS_FAIL: 'media_worker' }]) {
        writeFileSync(fixture.log, '');
        const destination =
          script === 'restore-compose.sh'
            ? backup
            : join(fixture.directory, JSON.stringify(environment));
        const result = fixture.run(script, destination, environment);
        assert.notEqual(result.status, 0);
        const commands = readFileSync(fixture.log, 'utf8').trim().split('\n');
        assert.ok(commands.length >= 2);
        assert.doesNotMatch(commands.join('\n'), /"(?:stop|start|run|exec)"/u);
        assert.deepEqual(JSON.parse(readFileSync(fixture.state, 'utf8')), []);
      }
    }
  } finally {
    rmSync(fixture.directory, { recursive: true, force: true });
  }
});

test('phase 12 media evidence requires successful jobs for the exact uploaded images', () => {
  const directory = mkdtempSync(join(tmpdir(), 'zglosto-media-evidence-'));
  try {
    const report = join(directory, 'load.json');
    writeFileSync(
      report,
      JSON.stringify({
        scenario: 'incident-write',
        passed: true,
        requests: 1,
        failures: 0,
        mediaTargets: [
          {
            incidentId: '00000000-0000-4000-8000-000000000001',
            imageId: '00000000-0000-4000-8000-000000000002',
          },
        ],
      }),
    );
    const run = (state: string, storageFailure = false) =>
      spawnSync(
        'bash',
        [
          '-e',
          '-c',
          `
      source scripts/lib/phase12-media.sh
      compose() {
        if [ "$3" = database ]; then
          query=$(cat)
          printf '%s\\n' "$query" >&2
          case "$query" in
            *json_agg*) printf '%s\\n' '[{"processedKey":"processed"}]' ;;
            *) printf '%s\\n' "$MOCK_MEDIA_STATE" ;;
          esac
        elif [ "$3" = media_worker ]; then
          cat >&2
          [ "$MOCK_STORAGE_FAILURE" = false ]
        fi
      }
      verify_phase12_media_jobs "$1" compose
    `,
          'bash',
          report,
        ],
        {
          cwd: root,
          env: {
            ...process.env,
            MOCK_MEDIA_STATE: state,
            MOCK_STORAGE_FAILURE: String(storageFailure),
          },
          encoding: 'utf8',
        },
      );
    const failed = run('0|1|0|1');
    assert.equal(failed.status, 1);
    assert.match(failed.stderr, /media jobs failed or are missing/u);
    assert.match(failed.stderr, /00000000-0000-4000-8000-000000000002/u);
    assert.match(failed.stderr, /job\.image_revision = image\.revision/u);
    assert.match(failed.stderr, /processed_mime_type = 'image\/webp'/u);
    const verified = run('0|0|1|1');
    assert.equal(verified.status, 0, verified.stderr);
    assert.match(verified.stdout, /Verified 1 load-test media jobs/u);
    assert.match(verified.stderr, /"processedKey":"processed"/u);
    const missing = run('0|0|1|1', true);
    assert.equal(missing.status, 1);
    assert.doesNotMatch(missing.stdout, /Verified/u);
    writeFileSync(
      report,
      '{"scenario":"incident-write","passed":true,"requests":0,"failures":0,"mediaTargets":[]}',
    );
    const empty = run('0|0|0|0');
    assert.equal(empty.status, 1);
    assert.match(empty.stderr, /Missing or invalid incident-write media targets/u);
    assert.doesNotMatch(empty.stderr, /SELECT/u);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('resource sizing requires a successful monitor and fresh evidence', () => {
  const directory = mkdtempSync(join(tmpdir(), 'zglosto-resource-evidence-'));
  try {
    const bin = join(directory, 'bin');
    mkdirSync(bin);
    writeFileSync(join(bin, 'docker'), '#!/bin/bash\nexit 0\n', { mode: 0o755 });
    writeFileSync(
      join(bin, 'bun'),
      `#!${process.execPath}
      const fs = require('node:fs');
      const path = require('node:path');
      const args = process.argv.slice(2);
      const field = key => args[args.indexOf(key) + 1];
      const ready = path.join(process.env.PHASE12_ARTIFACT_DIR, 'monitor-ready');
      if (args[0].endsWith('phase12-resource-monitor.ts')) {
        process.on('SIGTERM', () => {
          if (process.env.MONITOR_RESULT === 'bad-status') process.exit(7);
          if (process.env.MONITOR_RESULT === 'ok') {
            const report = { schemaVersion: 1, kind: 'local-resource-measurement',
              project: field('--project'), profile: field('--profile'),
              completion: 'signal', samples: 1, containers: [{name: 'test-backend'}] };
            fs.writeFileSync(field('--output'), JSON.stringify(report));
          }
          process.exit(0);
        });
        fs.writeFileSync(ready, '');
        setInterval(() => {}, 1000);
      } else if (args[0].endsWith('phase12-observability-drill.ts')) {
        const deadline = Date.now() + 3000;
        while (!fs.existsSync(ready) && Date.now() < deadline) Bun.sleepSync(10);
        process.exit(fs.existsSync(ready) ? 0 : 1);
      } else {
        process.exit(require('node:child_process').spawnSync(process.execPath, args, {stdio: 'inherit'}).status ?? 1);
      }
    `,
      { mode: 0o755 },
    );
    for (const result of ['bad-status', 'no-report', 'ok']) {
      const artifacts = join(directory, result);
      mkdirSync(artifacts);
      writeFileSync(join(artifacts, 'resources.json'), '{"stale":true}');
      const measured = spawnSync('bash', ['scripts/phase12-resource-profile.sh', 'observability'], {
        cwd: root,
        env: {
          ...process.env,
          PATH: `${bin}:${process.env.PATH}`,
          PHASE12_ALLOW_DESTRUCTIVE: '1',
          PHASE12_ARTIFACT_DIR: artifacts,
          MONITOR_RESULT: result,
        },
        encoding: 'utf8',
        timeout: 10_000,
      });
      const report = readFileSync(join(artifacts, 'resources.json'), 'utf8');
      const runLog = readFileSync(join(artifacts, 'run.log'), 'utf8');
      if (result === 'ok') {
        assert.equal(measured.status, 0, measured.stderr + runLog);
        assert.match(report, /local-resource-measurement/u);
      } else {
        assert.equal(measured.status, 1, measured.stderr + runLog);
        assert.match(
          runLog,
          /resource monitor (?:exited unsuccessfully|did not produce)/u,
          measured.stderr,
        );
        assert.equal(report, '{"stale":true}');
      }
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('IAM bootstrap rejects reused root identity before any RC request', () => {
  const result = spawnSync('sh', [join(root, 'scripts/provision-storage-iam.sh')], {
    env: {
      PATH: process.env.PATH!,
      RUSTFS_ROOT_ACCESS_KEY: 'root-fixture',
      RUSTFS_ROOT_SECRET_KEY: 'root-secret-fixture',
      S3_ACCESS_KEY_ID: 'root-fixture',
      S3_SECRET_ACCESS_KEY: 'backend-secret-fixture',
      S3_WORKER_ACCESS_KEY_ID: 'worker-fixture',
      S3_WORKER_SECRET_ACCESS_KEY: 'worker-secret-fixture',
      S3_OPERATIONS_ACCESS_KEY_ID: 'operations-fixture',
      S3_OPERATIONS_SECRET_ACCESS_KEY: 'operations-secret-fixture',
    },
    encoding: 'utf8',
  });
  assert.equal(result.status, 78);
  assert.match(result.stderr, /identities must differ/u);
  assert.doesNotMatch(result.stderr, /root-secret-fixture|backend-secret-fixture/u);
});

test('backup fails closed when ZGLOSTO_BACKUP_REQUIRE_ENCRYPTION=1 without a PQ recipient', () => {
  const fixture = maintenanceFixture();
  try {
    const missingRecipient = fixture.run('backup-compose.sh', join(fixture.directory, 'plain'), {
      ZGLOSTO_BACKUP_REQUIRE_ENCRYPTION: '1',
      ZGLOSTO_BACKUP_AGE_RECIPIENT_FILE: '',
    });
    assert.equal(missingRecipient.status, 65, missingRecipient.stderr);
    assert.match(missingRecipient.stderr, /ZGLOSTO_BACKUP_REQUIRE_ENCRYPTION=1/u);
    assert.equal(existsSync(fixture.log), false);

    const invalidFlag = fixture.run('backup-compose.sh', join(fixture.directory, 'ambiguous'), {
      ZGLOSTO_BACKUP_REQUIRE_ENCRYPTION: 'true',
    });
    assert.equal(invalidFlag.status, 65, invalidFlag.stderr);
    assert.match(invalidFlag.stderr, /must be 0 or 1/u);
  } finally {
    rmSync(fixture.directory, { recursive: true, force: true });
  }
});

test('IAM bootstrap rejects unreadable S3_TLS_CA_PATH before invoking RC', () => {
  const result = spawnSync('sh', [join(root, 'scripts/provision-storage-iam.sh')], {
    env: {
      PATH: process.env.PATH!,
      RUSTFS_ROOT_ACCESS_KEY: 'root-fixture',
      RUSTFS_ROOT_SECRET_KEY: 'root-secret-fixture',
      S3_ACCESS_KEY_ID: 'backend-fixture',
      S3_SECRET_ACCESS_KEY: 'backend-secret-fixture',
      S3_WORKER_ACCESS_KEY_ID: 'worker-fixture',
      S3_WORKER_SECRET_KEY: 'worker-secret-fixture',
      S3_WORKER_SECRET_ACCESS_KEY: 'worker-secret-fixture',
      S3_OPERATIONS_ACCESS_KEY_ID: 'operations-fixture',
      S3_OPERATIONS_SECRET_ACCESS_KEY: 'operations-secret-fixture',
      S3_BUCKET: 'zglosto-test',
      S3_REGION: 'eu-central-1',
      S3_OBJECT_PREFIX: 'incidents',
      S3_ENDPOINT: 'https://rustfs:9000',
      S3_TLS_CA_PATH: '/nonexistent/service-ca.crt',
    },
    encoding: 'utf8',
  });
  assert.equal(result.status, 78);
  assert.match(result.stderr, /Unreadable S3_TLS_CA_PATH/u);
});

const opensslSupportsHybrid = (() => {
  const check = spawnSync('openssl', ['list', '-tls-groups'], { encoding: 'utf8' });
  return check.status === 0 && check.stdout.includes('X25519MLKEM768');
})();

test(
  'phase 12 transport PQC probe verifies hybrid KEX, classical fallback and CA rejection',
  { skip: !opensslSupportsHybrid },
  async () => {
    const directory = mkdtempSync(join(tmpdir(), 'zglosto-pqc-transport-'));
    try {
      const certPath = join(directory, 'server.crt');
      const keyPath = join(directory, 'server.key');
      const foreignCertPath = join(directory, 'foreign.crt');
      const foreignKeyPath = join(directory, 'foreign.key');
      execFileSync(
        'openssl',
        [
          'req',
          '-x509',
          '-newkey',
          'ec',
          '-pkeyopt',
          'ec_paramgen_curve:P-256',
          '-nodes',
          '-keyout',
          keyPath,
          '-out',
          certPath,
          '-days',
          '7',
          '-subj',
          '/CN=backend',
          '-addext',
          'subjectAltName=DNS:backend,DNS:localhost,IP:127.0.0.1',
        ],
        { stdio: 'ignore' },
      );
      execFileSync(
        'openssl',
        [
          'req',
          '-x509',
          '-newkey',
          'ec',
          '-pkeyopt',
          'ec_paramgen_curve:P-256',
          '-nodes',
          '-keyout',
          foreignKeyPath,
          '-out',
          foreignCertPath,
          '-days',
          '7',
          '-subj',
          '/CN=foreign',
          '-addext',
          'subjectAltName=DNS:foreign',
        ],
        { stdio: 'ignore' },
      );

      const server = createServer(
        {
          cert: readFileSync(certPath),
          ecdhCurve: 'X25519MLKEM768:X25519:P-256',
          key: readFileSync(keyPath),
          minVersion: 'TLSv1.3',
        },
        (_request, response) => {
          response.writeHead(200);
          response.end('ok');
        },
      );
      await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
      try {
        const address = server.address();
        assert.ok(address !== null && typeof address !== 'string');
        const validTargets = join(directory, 'valid-targets.json');
        writeFileSync(
          validTargets,
          JSON.stringify([
            {
              caFile: certPath,
              host: '127.0.0.1',
              minimumCertificateDays: 1,
              name: 'backend-tls',
              port: address.port,
              protocol: 'tls',
              requireClassicalFallback: true,
              requirePqc: true,
              servername: 'backend',
            },
          ]),
        );
        const probeScript = join(root, 'scripts', 'phase12-transport-pqc-test.ts');
        const runProbe = (targetsPath: string) =>
          new Promise<{ status: number; stderr: string; stdout: string }>((done) => {
            execFile(
              'bun',
              [probeScript, '--targets-file', targetsPath],
              { cwd: root, encoding: 'utf8', timeout: 15_000 },
              (error, stdout, stderr) => {
                const status =
                  error === null
                    ? 0
                    : typeof (error as { code?: unknown }).code === 'number'
                      ? (error as { code: number }).code
                      : 1;
                done({ status, stderr, stdout });
              },
            );
          });
        const passed = await runProbe(validTargets);
        assert.equal(passed.status, 0, passed.stderr + passed.stdout);
        const report = JSON.parse(passed.stdout) as {
          passed: boolean;
          targets: Array<{
            classicalFallback: { ok: boolean };
            defaultClient: { negotiatedGroup: string | null; ok: boolean };
            hybridOnly: { ok: boolean };
          }>;
        };
        assert.equal(report.passed, true);
        assert.equal(report.targets[0]?.defaultClient.ok, true);
        assert.match(report.targets[0]?.defaultClient.negotiatedGroup ?? '', /X25519MLKEM768/u);
        assert.equal(report.targets[0]?.hybridOnly.ok, true);
        assert.equal(report.targets[0]?.classicalFallback.ok, true);

        const foreignTargets = join(directory, 'foreign-targets.json');
        writeFileSync(
          foreignTargets,
          JSON.stringify([
            {
              caFile: foreignCertPath,
              host: '127.0.0.1',
              minimumCertificateDays: 1,
              name: 'backend-foreign-ca',
              port: address.port,
              protocol: 'tls',
              requirePqc: true,
              servername: 'backend',
            },
          ]),
        );
        const rejected = await runProbe(foreignTargets);
        assert.notEqual(rejected.status, 0);
      } finally {
        await new Promise<void>((done) => server.close(() => done()));
      }
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  },
);
