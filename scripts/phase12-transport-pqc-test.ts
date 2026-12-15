import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { parseSClientOutput } from './lib/openssl-s-client.ts';

type TransportProtocol = 'postgres-starttls' | 'tls';

type TransportTarget = {
  caFile: string;
  certFile: string | null;
  foreignCaFile: string | null;
  host: string;
  keyFile: string | null;
  minimumCertificateDays: number;
  name: string;
  port: number;
  protocol: TransportProtocol;
  requireClassicalFallback: boolean;
  requirePqc: boolean;
  servername: string;
};

type HandshakeProbeResult = {
  certificateVerifyFailed: boolean;
  cipher: string | null;
  error: string | null;
  negotiatedGroup: string | null;
  notAfter: string | null;
  ok: boolean;
  protocol: string | null;
  remainingDays: number | null;
};

type TargetEvidence = {
  classicalFallback: HandshakeProbeResult;
  defaultClient: HandshakeProbeResult;
  foreignCaProbe: HandshakeProbeResult | null;
  foreignCaRejected: boolean | null;
  host: string;
  hybridOnly: HandshakeProbeResult;
  name: string;
  passed: boolean;
  port: number;
  protocol: TransportProtocol;
  requireClassicalFallback: boolean;
  requirePqc: boolean;
  servername: string;
};

function asRecord(value: unknown, path: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error(`${path} must be an object`);
  }
  return value as Record<string, unknown>;
}

function requiredString(record: Record<string, unknown>, key: string, path: string): string {
  const value = record[key];
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(`${path}.${key} must be a non-empty string`);
  }
  return value.trim();
}

function optionalString(record: Record<string, unknown>, key: string, path: string): string | null {
  if (!Object.hasOwn(record, key) || record[key] === null) return null;
  return requiredString(record, key, path);
}

function parsePort(record: Record<string, unknown>, path: string): number {
  const value = record.port;
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 65_535) {
    throw new Error(`${path}.port must be an integer between 1 and 65535`);
  }
  return value;
}

function parsePositiveInt(
  record: Record<string, unknown>,
  key: string,
  fallback: number,
  path: string,
): number {
  if (!Object.hasOwn(record, key)) return fallback;
  const value = record[key];
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1) {
    throw new Error(`${path}.${key} must be a positive integer`);
  }
  return value;
}

function parseBoolean(
  record: Record<string, unknown>,
  key: string,
  fallback: boolean,
  path: string,
): boolean {
  if (!Object.hasOwn(record, key)) return fallback;
  const value = record[key];
  if (typeof value !== 'boolean') {
    throw new Error(`${path}.${key} must be a boolean`);
  }
  return value;
}

function parseTargets(raw: unknown): TransportTarget[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new Error('Targets JSON must be a non-empty array');
  }
  const allowedKeys = new Set([
    'caFile',
    'certFile',
    'foreignCaFile',
    'host',
    'keyFile',
    'minimumCertificateDays',
    'name',
    'port',
    'protocol',
    'requireClassicalFallback',
    'requirePqc',
    'servername',
  ]);
  return raw.map((entry, index) => {
    const path = `targets[${String(index)}]`;
    const record = asRecord(entry, path);
    for (const key of Object.keys(record)) {
      if (!allowedKeys.has(key)) throw new Error(`${path}.${key} is not a supported field`);
    }
    const protocolValue = Object.hasOwn(record, 'protocol') ? record.protocol : 'tls';
    if (protocolValue !== 'tls' && protocolValue !== 'postgres-starttls') {
      throw new Error(`${path}.protocol must be tls or postgres-starttls`);
    }
    const certFile = optionalString(record, 'certFile', path);
    const keyFile = optionalString(record, 'keyFile', path);
    if ((certFile === null) !== (keyFile === null)) {
      throw new Error(`${path}: certFile and keyFile must both be provided for mTLS targets`);
    }
    return {
      caFile: requiredString(record, 'caFile', path),
      certFile,
      foreignCaFile: optionalString(record, 'foreignCaFile', path),
      host: requiredString(record, 'host', path),
      keyFile,
      minimumCertificateDays: parsePositiveInt(record, 'minimumCertificateDays', 1, path),
      name: requiredString(record, 'name', path),
      port: parsePort(record, path),
      protocol: protocolValue,
      requireClassicalFallback: parseBoolean(record, 'requireClassicalFallback', true, path),
      requirePqc: parseBoolean(record, 'requirePqc', true, path),
      servername: requiredString(record, 'servername', path),
    };
  });
}

function argumentValue(cliArguments: string[], flag: string): string | null {
  const index = cliArguments.indexOf(flag);
  if (index < 0) return null;
  const value = cliArguments[index + 1];
  if (!value || value.startsWith('--')) {
    throw new Error(`${flag} requires a value`);
  }
  return value;
}

function parseCertificateEndDate(
  pemText: string,
): { notAfter: string; remainingDays: number } | null {
  const match = pemText.match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/u);
  if (!match) return null;
  const x509 = spawnSync('openssl', ['x509', '-noout', '-enddate'], {
    encoding: 'utf8',
    input: match[0],
    timeout: 5_000,
  });
  if (x509.status !== 0) return null;
  const endLine = x509.stdout.trim();
  const notAfter = endLine.replace(/^notAfter=/u, '').trim();
  const timestamp = Date.parse(notAfter);
  if (!Number.isFinite(timestamp)) return null;
  const remainingDays = Math.floor((timestamp - Date.now()) / (24 * 60 * 60 * 1_000));
  return { notAfter, remainingDays };
}

function runOpenSslHandshake(
  target: TransportTarget,
  groups: string,
  caFile: string = target.caFile,
): HandshakeProbeResult {
  const arguments_ = [
    's_client',
    '-connect',
    `${target.host}:${String(target.port)}`,
    '-servername',
    target.servername,
    '-CAfile',
    caFile,
    '-verify_return_error',
    '-verify_hostname',
    target.servername,
    '-tls1_3',
    '-groups',
    groups,
  ];
  if (target.protocol === 'postgres-starttls') {
    arguments_.push('-starttls', 'postgres');
  }
  if (target.certFile !== null && target.keyFile !== null) {
    arguments_.push('-cert', target.certFile, '-key', target.keyFile);
  }

  const execution = spawnSync('openssl', arguments_, {
    encoding: 'utf8',
    input: '',
    timeout: 8_000,
  });
  const combined = `${execution.stdout ?? ''}\n${execution.stderr ?? ''}`;
  const handshake = parseSClientOutput(combined);
  const certInfo = parseCertificateEndDate(execution.stdout ?? '');

  const ok =
    execution.error === undefined &&
    execution.status === 0 &&
    handshake.verifyOk &&
    handshake.protocol === 'TLSv1.3';
  const certificateVerifyFailed =
    execution.error === undefined &&
    !handshake.verifyOk &&
    /verify error:|certificate verify failed|self-signed certificate|unable to get local issuer certificate|unable to verify the first certificate|Verify return code:\s*(?!0\s*\(ok\))\d+/iu.test(
      combined,
    );
  return {
    certificateVerifyFailed,
    cipher: handshake.cipher,
    error: ok
      ? null
      : (
          execution.error?.message ||
          execution.stderr ||
          execution.stdout ||
          'openssl s_client failed'
        )
          .trim()
          .split('\n')
          .slice(-4)
          .join(' | '),
    negotiatedGroup: handshake.negotiatedGroup,
    notAfter: certInfo?.notAfter ?? null,
    ok,
    protocol: handshake.protocol,
    remainingDays: certInfo?.remainingDays ?? null,
  };
}

const cliArguments = process.argv.slice(2);
const targetsFilePath =
  argumentValue(cliArguments, '--targets-file') ??
  process.env.PHASE12_TRANSPORT_TARGETS_FILE?.trim() ??
  null;
if (targetsFilePath === null) {
  throw new Error(
    'Provide --targets-file <path> or PHASE12_TRANSPORT_TARGETS_FILE with TLS/PgBouncer/service targets JSON',
  );
}
if (!existsSync(targetsFilePath)) {
  throw new Error(`Transport targets file does not exist: ${targetsFilePath}`);
}

const opensslVersionCheck = spawnSync('openssl', ['version'], { encoding: 'utf8', timeout: 3_000 });
if (opensslVersionCheck.status !== 0) {
  throw new Error('OpenSSL CLI (3.5+ recommended for X25519MLKEM768) is required');
}
const opensslVersion = opensslVersionCheck.stdout.trim();
const opensslGroupsCheck = spawnSync('openssl', ['list', '-tls-groups'], {
  encoding: 'utf8',
  timeout: 3_000,
});
const opensslSupportsHybrid =
  opensslGroupsCheck.status === 0 && opensslGroupsCheck.stdout.includes('X25519MLKEM768');

const targets = parseTargets(JSON.parse(readFileSync(targetsFilePath, 'utf8')) as unknown);

const results: TargetEvidence[] = targets.map((target) => {
  // OpenSSL 3.0 rejects unknown group names outright; keep the baseline probe usable when PQC is optional.
  const baselineGroups =
    opensslSupportsHybrid || target.requirePqc
      ? 'X25519MLKEM768:X25519:prime256v1'
      : 'X25519:prime256v1';
  const defaultClient = runOpenSslHandshake(target, baselineGroups);
  const hybridOnly = runOpenSslHandshake(target, 'X25519MLKEM768');
  const classicalFallback = runOpenSslHandshake(target, 'X25519:prime256v1');
  // A chain that only verifies against an unrelated CA must be refused with a cert verification error.
  const foreignCaProbe =
    target.foreignCaFile === null
      ? null
      : runOpenSslHandshake(target, baselineGroups, target.foreignCaFile);
  const foreignCaRejected =
    foreignCaProbe === null ? null : !foreignCaProbe.ok && foreignCaProbe.certificateVerifyFailed;

  const certificateFresh =
    defaultClient.remainingDays !== null &&
    defaultClient.remainingDays >= target.minimumCertificateDays;
  const defaultNegotiatedHybrid =
    defaultClient.negotiatedGroup !== null &&
    defaultClient.negotiatedGroup.toUpperCase().includes('MLKEM');
  const hybridSatisfied = !target.requirePqc || (hybridOnly.ok && defaultNegotiatedHybrid);
  const classicalSatisfied = !target.requireClassicalFallback || classicalFallback.ok;
  const passed =
    defaultClient.ok &&
    certificateFresh &&
    hybridSatisfied &&
    classicalSatisfied &&
    foreignCaRejected !== false;

  return {
    classicalFallback,
    defaultClient,
    foreignCaProbe,
    foreignCaRejected,
    host: target.host,
    hybridOnly,
    name: target.name,
    passed,
    port: target.port,
    protocol: target.protocol,
    requireClassicalFallback: target.requireClassicalFallback,
    requirePqc: target.requirePqc,
    servername: target.servername,
  };
});

const passed = results.every((entry) => entry.passed);
const report = {
  schemaVersion: 1,
  phase: '12',
  kind: 'pqc-transport-verification',
  opensslVersion,
  targets: results,
  passed,
  capturedAt: new Date().toISOString(),
};

const serialized = `${JSON.stringify(report, null, 2)}\n`;
const outputPath = process.env.PHASE12_EVIDENCE_FILE?.trim();
if (outputPath) writeFileSync(outputPath, serialized, { mode: 0o600 });
process.stdout.write(serialized);
if (!passed) process.exitCode = 1;
