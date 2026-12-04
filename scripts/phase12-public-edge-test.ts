import { lookup } from 'node:dns/promises';
import { writeFileSync } from 'node:fs';
import { connect } from 'node:tls';

const rawBaseUrl = process.env.PHASE12_PUBLIC_BASE_URL;
if (!rawBaseUrl) throw new Error('PHASE12_PUBLIC_BASE_URL is required');

const baseUrl = new URL(rawBaseUrl);
if (baseUrl.protocol !== 'https:') {
  throw new Error('PHASE12_PUBLIC_BASE_URL must use https');
}
if (baseUrl.username || baseUrl.password || baseUrl.search || baseUrl.hash) {
  throw new Error('PHASE12_PUBLIC_BASE_URL must not contain credentials, query or fragment');
}

const minimumCertificateDays = Number.parseInt(
  process.env.PHASE12_MINIMUM_CERTIFICATE_DAYS ?? '14',
  10,
);
if (!Number.isSafeInteger(minimumCertificateDays) || minimumCertificateDays < 1) {
  throw new Error('PHASE12_MINIMUM_CERTIFICATE_DAYS must be a positive integer');
}

const addresses = await lookup(baseUrl.hostname, { all: true });
if (addresses.length === 0) throw new Error(`DNS returned no addresses for ${baseUrl.hostname}`);

type EdgeCertificate = {
  authorizationError: string | null;
  authorized: boolean;
  fingerprint256: string;
  issuer: string;
  subject: string;
  subjectAlternativeName: string;
  validTo: string;
  protocol: string | null;
};

function probeTls(origin: URL, hybridOnly: boolean): Promise<EdgeCertificate> {
  return new Promise((resolve, reject) => {
    const socket = connect({
      host: origin.hostname,
      port: Number.parseInt(origin.port || '443', 10),
      servername: origin.hostname,
      ...(hybridOnly ? { minVersion: 'TLSv1.3', ecdhCurve: 'X25519MLKEM768' } : {}),
      rejectUnauthorized: true,
      timeout: 5_000,
    });
    socket.once('secureConnect', () => {
      const peer = socket.getPeerCertificate();
      resolve({
        authorizationError: socket.authorizationError?.message ?? null,
        authorized: socket.authorized,
        fingerprint256: peer.fingerprint256 ?? '',
        issuer: [peer.issuer?.CN ?? 'unknown'].flat().join(', '),
        subject: [peer.subject?.CN ?? 'unknown'].flat().join(', '),
        subjectAlternativeName: peer.subjectaltname ?? '',
        validTo: peer.valid_to,
        protocol: socket.getProtocol(),
      });
      socket.end();
    });
    socket.once('timeout', () => {
      socket.destroy(new Error('TLS handshake timed out'));
    });
    socket.once('error', reject);
  });
}

const certificate = await probeTls(baseUrl, false);

const certificateValidTo = Date.parse(certificate.validTo);
if (!certificate.authorized || !Number.isFinite(certificateValidTo)) {
  throw new Error('Public certificate is not trusted or has an invalid expiration date');
}
const remainingCertificateDays = Math.floor(
  (certificateValidTo - Date.now()) / (24 * 60 * 60 * 1_000),
);
if (remainingCertificateDays < minimumCertificateDays) {
  throw new Error(
    `Public certificate expires in ${String(remainingCertificateDays)} days; at least ${String(minimumCertificateDays)} required`,
  );
}

const uploadOrigin = process.env.PHASE12_UPLOAD_ORIGIN;
const hybridOrigins =
  process.env.PHASE12_REQUIRE_PQC === '1'
    ? [baseUrl, ...(uploadOrigin ? [new URL(uploadOrigin)] : [])]
    : [];
const hybridTls = await Promise.all(
  hybridOrigins.map(async (origin) => {
    if (
      origin.protocol !== 'https:' ||
      origin.username ||
      origin.password ||
      origin.search ||
      origin.hash
    ) {
      throw new Error(
        'Public TLS probes require HTTPS origins without credentials, query or fragment',
      );
    }
    const hybrid = await probeTls(origin, true).catch((cause: unknown) => {
      throw new Error(`X25519MLKEM768 handshake failed for ${origin.origin}`, { cause });
    });
    if (!hybrid.authorized || hybrid.protocol !== 'TLSv1.3') {
      throw new Error(`Expected verified TLS 1.3 for ${origin.origin}`);
    }
    return { origin: origin.origin, protocol: hybrid.protocol, group: 'X25519MLKEM768' };
  }),
);

const routes = ['/health', '/api/health/ready', '/api/auth/get-session', '/llm/health'] as const;
const routeResults = await Promise.all(
  routes.map(async (path) => {
    const response = await fetch(new URL(path, baseUrl), {
      redirect: 'error',
      signal: AbortSignal.timeout(7_000),
    });
    await response.arrayBuffer();
    return {
      path,
      status: response.status,
      ok: response.ok,
      strictTransportSecurity: response.headers.get('strict-transport-security'),
    };
  }),
);

const passed =
  routeResults.every(({ ok, strictTransportSecurity }) => ok && strictTransportSecurity !== null) &&
  certificate.authorized;
const report = {
  schemaVersion: 1,
  phase: '12',
  baseUrl: baseUrl.origin,
  dns: addresses.map(({ address, family }) => ({ address, family })),
  certificate: {
    ...certificate,
    remainingDays: remainingCertificateDays,
    minimumDays: minimumCertificateDays,
  },
  hybridTls,
  routes: routeResults,
  passed,
  capturedAt: new Date().toISOString(),
};
const serialized = `${JSON.stringify(report, null, 2)}\n`;
const outputPath = process.env.PHASE12_EVIDENCE_FILE;
if (outputPath) writeFileSync(outputPath, serialized, { mode: 0o600 });
process.stdout.write(serialized);
if (!passed) process.exitCode = 1;
