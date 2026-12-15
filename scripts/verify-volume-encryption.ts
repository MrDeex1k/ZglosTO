import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

// Runtime at-rest encryption contract for PostgreSQL and media volumes.
// A StorageClass or volume name is never accepted as proof: the host check
// inspects the real block-device chain, and the cluster check inspects the
// bound PersistentVolumes. Everything that cannot be proven fails closed.

const REQUIRED_LUKS_TYPE = 'LUKS2';
const REQUIRED_CIPHER = 'aes-xts-plain64';
// XTS splits the key in two, so 512 bits are required for AES-256-XTS.
const REQUIRED_KEY_BITS = 512;

const COMPOSE_VOLUMES = { required: ['postgres-data'], ifPresent: ['rustfs-data'] } as const;
const CLUSTER_CLAIM_PREFIXES = ['postgres-data-database-', 'rustfs-data-rustfs-'] as const;

type Json = Record<string, unknown>;

interface BlockDevice {
  name: string;
  type: string;
  children?: BlockDevice[];
}

export interface CryptStatus {
  type: string;
  cipher: string;
  keyBits: number;
}

function record(value: unknown): Json {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Json) : {};
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/**
 * Names of dm-crypt mappings covering every backing-device branch in
 * `lsblk --json --inverse` output. Returns an empty array if any backing
 * branch reaches a non-crypt leaf (for example, an LVM volume spanning one
 * encrypted and one plaintext partition).
 */
export function cryptMappings(lsblkJson: string): string[] {
  const parsed = record(JSON.parse(lsblkJson));
  const devices = Array.isArray(parsed.blockdevices) ? (parsed.blockdevices as BlockDevice[]) : [];
  if (!devices.length) return [];
  const found: string[] = [];
  const isBranchEncrypted = (device: BlockDevice): boolean => {
    if (device.type === 'crypt') {
      found.push(device.name);
      return true;
    }
    const children = device.children ?? [];
    if (!children.length) return false;
    return children.every((child) => isBranchEncrypted(child));
  };
  if (!devices.every((device) => isBranchEncrypted(device))) return [];
  return [...new Set(found)];
}

export function parseCryptStatus(output: string): CryptStatus {
  const field = (name: string): string =>
    new RegExp(`^\\s*${name}:\\s*(.+?)\\s*$`, 'mu').exec(output)?.[1] ?? '';
  return {
    type: field('type'),
    cipher: field('cipher'),
    keyBits: Number(/^(\d+)\s+bits$/u.exec(field('keysize'))?.[1] ?? 0),
  };
}

export function cryptStatusProblems(status: CryptStatus): string[] {
  const problems: string[] = [];
  if (status.type !== REQUIRED_LUKS_TYPE)
    problems.push(`type ${status.type || 'unknown'} != ${REQUIRED_LUKS_TYPE}`);
  if (status.cipher !== REQUIRED_CIPHER)
    problems.push(`cipher ${status.cipher || 'unknown'} != ${REQUIRED_CIPHER}`);
  if (status.keyBits < REQUIRED_KEY_BITS)
    problems.push(`key ${status.keyBits} bits < ${REQUIRED_KEY_BITS}`);
  return problems;
}

export interface ClusterVolumeFinding {
  claim: string;
  ok: boolean;
  reason: string;
  /** Node-side proof that still has to be collected with `host --path`. */
  hostCheck?: { node: string; path: string };
}

function claimMatches(name: string): boolean {
  return CLUSTER_CLAIM_PREFIXES.some((prefix) => name.startsWith(prefix));
}

function nodeOf(pv: Json): string {
  const terms = record(record(record(pv.spec).nodeAffinity).required).nodeSelectorTerms;
  for (const term of Array.isArray(terms) ? terms : []) {
    for (const expression of (record(term).matchExpressions as Json[] | undefined) ?? []) {
      const values = record(expression).values;
      if (Array.isArray(values) && typeof values[0] === 'string') return values[0];
    }
  }
  return '';
}

/**
 * Evaluates bound PVs (not StorageClass names). Longhorn volumes must carry the
 * encrypted flag and node-stage Secret on the PV itself; host-path provisioners
 * have no volume encryption, so they need host attestation of the node path.
 */
export function evaluateClusterVolumes(
  pvcList: Json,
  pvList: Json,
  storageClassList: Json,
): ClusterVolumeFinding[] {
  const items = (list: Json): Json[] => (Array.isArray(list.items) ? (list.items as Json[]) : []);
  const pvs = new Map(items(pvList).map((pv) => [text(record(pv.metadata).name), pv]));
  const classes = new Map(
    items(storageClassList).map((sc) => [text(record(sc.metadata).name), sc]),
  );
  const findings: ClusterVolumeFinding[] = [];
  for (const pvc of items(pvcList)) {
    const claim = text(record(pvc.metadata).name);
    if (!claimMatches(claim)) continue;
    const pv = pvs.get(text(record(pvc.spec).volumeName));
    if (!pv || text(record(pvc.status).phase) !== 'Bound') {
      findings.push({ claim, ok: false, reason: 'claim is not bound to a PersistentVolume' });
      continue;
    }
    const spec = record(pv.spec);
    const csi = record(spec.csi);
    const driver = text(csi.driver);
    const storageClass = classes.get(text(spec.storageClassName));
    const provisioner = driver || text(storageClass?.provisioner);
    if (driver === 'driver.longhorn.io') {
      const attributes = record(csi.volumeAttributes);
      const stageSecret = text(record(csi.nodeStageSecretRef).name);
      if (attributes.encrypted !== 'true' || !stageSecret) {
        findings.push({
          claim,
          ok: false,
          reason: 'Longhorn PV is not encrypted (encrypted!=true or no nodeStageSecretRef)',
        });
        continue;
      }
      // CRYPTO_KEY_SIZE lives in a Secret; stay incomplete until node-side attestation proves LUKS2 512-bit XTS.
      findings.push({
        claim,
        ok: false,
        reason:
          'Longhorn PV has encrypted=true and nodeStageSecretRef; node-side host attestation required to prove LUKS2 cipher and 512-bit key',
        hostCheck: {
          node: '<node running the pod>',
          path: `/dev/mapper/${text(csi.volumeHandle)}`,
        },
      });
      continue;
    }
    const localPath = text(record(spec.hostPath).path) || text(record(spec.local).path);
    if (provisioner === 'rancher.io/local-path' && localPath) {
      findings.push({
        claim,
        ok: false,
        reason: 'local-path has no volume encryption; prove the node path is on LUKS2',
        hostCheck: { node: nodeOf(pv), path: localPath },
      });
      continue;
    }
    findings.push({
      claim,
      ok: false,
      reason: `provisioner ${provisioner || 'unknown'} is not covered by the encryption contract`,
    });
  }
  return findings;
}

const SINGLE_DEVICE_FILESYSTEMS = new Set(['ext2', 'ext3', 'ext4', 'xfs']);

function stripMountSubvolume(source: string): string {
  return source.trim().replace(/\[.*\]$/u, '');
}

/**
 * Resolves every backing block device for a mounted filesystem and fails closed
 * on multi-device or non-block layouts whose members cannot be enumerated.
 */
export function resolveFilesystemSources(
  fstype: string,
  source: string,
  sourcesOutput?: string,
): string[] {
  const normalizedType = fstype.trim().toLowerCase();
  if (SINGLE_DEVICE_FILESYSTEMS.has(normalizedType)) {
    const device = stripMountSubvolume(source);
    if (!device.startsWith('/dev/')) {
      throw new Error(
        `filesystem ${normalizedType} is on ${device || 'an unknown source'}, not a block device`,
      );
    }
    return [device];
  }
  if (normalizedType === 'btrfs') {
    const members = [
      ...new Set(
        (sourcesOutput ?? '')
          .split(/\r?\n/u)
          .map((line) => stripMountSubvolume(line))
          .filter(Boolean),
      ),
    ];
    if (!members.length) {
      throw new Error('btrfs filesystem members could not be enumerated via findmnt SOURCES');
    }
    for (const member of members) {
      if (!member.startsWith('/dev/')) {
        throw new Error(`btrfs member ${member} is not a block device`);
      }
    }
    return members;
  }
  throw new Error(
    `unsupported filesystem type ${normalizedType || 'unknown'}: cannot verify all backing devices`,
  );
}

/** Rejects remote Docker endpoints so local host checks cannot attest a remote daemon's paths. */
export function assertLocalDockerEndpoint(endpoint: string): void {
  const normalized = endpoint.trim();
  if (!normalized.startsWith('unix://')) {
    throw new Error(
      `remote or non-local Docker endpoint (${normalized || 'empty'}) cannot be attested with local host checks`,
    );
  }
}

function run(command: string, arguments_: readonly string[]): string {
  return execFileSync(command, arguments_, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}

function verifyLocalDockerDaemon(): void {
  const envHost = process.env.DOCKER_HOST?.trim();
  if (envHost) {
    assertLocalDockerEndpoint(envHost);
    return;
  }
  const contextHost = run('docker', [
    'context',
    'inspect',
    '--format',
    '{{.Endpoints.docker.Host}}',
  ]).trim();
  assertLocalDockerEndpoint(contextHost);
}

function hostSourcesForPath(path: string): string[] {
  if (path.startsWith('/dev/')) return [path];
  const parsed = record(
    JSON.parse(run('findmnt', ['--json', '--output', 'FSTYPE,SOURCE', '--target', path])),
  );
  const filesystems = Array.isArray(parsed.filesystems) ? (parsed.filesystems as Json[]) : [];
  const mount = record(filesystems[0]);
  const fstype = text(mount.fstype);
  const source = text(mount.source);
  const sourcesOutput =
    fstype.trim().toLowerCase() === 'btrfs'
      ? run('findmnt', ['--noheadings', '--output', 'SOURCES', '--target', path])
      : undefined;
  return resolveFilesystemSources(fstype, source, sourcesOutput);
}

function verifyHostPath(path: string): CryptStatus[] {
  if (process.platform !== 'linux') {
    throw new Error(
      `host checks require the Linux host that owns ${path} (Docker Desktop VMs cannot be attested)`,
    );
  }
  // A Longhorn mapping (/dev/mapper/...) is checked directly; anything else by all mount members.
  const sources = hostSourcesForPath(path);
  const verifiedMappings = new Set<string>();
  const statuses: CryptStatus[] = [];
  for (const source of sources) {
    const mappings = cryptMappings(
      run('lsblk', ['--json', '--inverse', '--output', 'NAME,TYPE', source]),
    );
    if (!mappings.length) throw new Error(`${path} (${source}) has no dm-crypt layer`);
    for (const name of mappings) {
      if (verifiedMappings.has(name)) continue;
      verifiedMappings.add(name);
      const status = parseCryptStatus(run('cryptsetup', ['status', name]));
      const problems = cryptStatusProblems(status);
      if (problems.length) throw new Error(`${path} via ${name}: ${problems.join(', ')}`);
      statuses.push(status);
    }
  }
  return statuses;
}

function composeVolumePath(volume: string): string | undefined {
  let raw: string;
  try {
    raw = run('docker', ['volume', 'inspect', volume]);
  } catch (error) {
    const stderr =
      error && typeof error === 'object' && 'stderr' in error
        ? String((error as { stderr?: unknown }).stderr ?? '')
        : '';
    if (/no such volume/iu.test(stderr)) return undefined;
    throw error;
  }
  const inspected = record((JSON.parse(raw) as unknown[])[0]);
  const options = record(inspected.Options);
  // A bind-backed local volume stores data at its device path, not the Docker mountpoint.
  if (text(options.o).split(',').includes('bind') && text(options.device))
    return text(options.device);
  return text(inspected.Mountpoint);
}

function main(argv: readonly string[]): void {
  const [mode, ...rest] = argv;
  const option = (name: string): string | undefined => {
    const index = rest.indexOf(name);
    return index >= 0 ? rest[index + 1] : undefined;
  };
  if (mode === 'host') {
    const path = option('--path');
    if (!path) throw new Error('Usage: verify-volume-encryption.ts host --path PATH');
    const statuses = verifyHostPath(path);
    console.log(
      `Encrypted at rest: ${path} (${statuses.map((s) => `${s.type} ${s.cipher} ${s.keyBits}-bit`).join('; ')})`,
    );
    return;
  }
  if (mode === 'compose') {
    const project = option('--project');
    if (!project) throw new Error('Usage: verify-volume-encryption.ts compose --project NAME');
    verifyLocalDockerDaemon();
    for (const name of [...COMPOSE_VOLUMES.required, ...COMPOSE_VOLUMES.ifPresent]) {
      const path = composeVolumePath(`${project}_${name}`);
      if (!path) {
        if ((COMPOSE_VOLUMES.required as readonly string[]).includes(name)) {
          throw new Error(`Volume ${project}_${name} does not exist`);
        }
        console.log(
          `Skipped ${name}: not used by this profile (external object storage needs SSE-KMS)`,
        );
        continue;
      }
      const statuses = verifyHostPath(path);
      console.log(
        `Encrypted at rest: ${name} -> ${path} (${statuses.map((s) => `${s.cipher} ${s.keyBits}-bit`).join('; ')})`,
      );
    }
    return;
  }
  if (mode === 'kubernetes') {
    const namespace = option('--namespace') ?? 'zglosto';
    const get = (...resource: string[]): Json =>
      record(JSON.parse(run('kubectl', ['get', ...resource, '-o', 'json'])));
    const findings = evaluateClusterVolumes(
      get('persistentvolumeclaims', '--namespace', namespace),
      get('persistentvolumes'),
      get('storageclasses'),
    );
    for (const finding of findings) {
      console.log(`${finding.ok ? 'OK  ' : 'FAIL'} ${finding.claim}: ${finding.reason}`);
      if (finding.hostCheck) {
        console.log(
          `     on node ${finding.hostCheck.node}: verify-volume-encryption.ts host --path ${finding.hostCheck.path}`,
        );
      }
    }
    if (!findings.some((finding) => finding.claim.startsWith(CLUSTER_CLAIM_PREFIXES[0]))) {
      throw new Error(`No PostgreSQL claim found in namespace ${namespace}`);
    }
    if (findings.some((finding) => !finding.ok)) process.exitCode = 1;
    return;
  }
  throw new Error(
    'Usage: verify-volume-encryption.ts host --path PATH | compose --project NAME | kubernetes [--namespace NS]',
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(
      `Volume encryption contract failed: ${error instanceof Error ? error.message : String(error)}`,
    );
    process.exit(1);
  }
}
