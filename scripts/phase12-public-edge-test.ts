import { spawnSync } from 'node:child_process';
import { lookup } from 'node:dns/promises';
import { readFileSync, writeFileSync } from 'node:fs';
import { request as httpsRequest } from 'node:https';
import { connect } from 'node:tls';
import { HYBRID_EXTERNAL_TLS_GROUPS } from '@zglosto/contracts';
import { parseSClientOutput } from './lib/openssl-s-client.ts';

const CLASSICAL_TLS_GROUPS = 'X25519:P-256';
const HYBRID_GROUP_NAME = 'X25519MLKEM768';

function parseHttpsOrigin(name: string, raw: string, allowPath: boolean): URL {
  const parsed = new URL(raw);
  if (parsed.protocol !== 'https:') {
    throw new Error(`${name} must use https`);
  }
  if (
    parsed.username ||
    parsed.password ||
    parsed.search ||
    parsed.hash ||
    (!allowPath && parsed.pathname !== '/')
  ) {
    throw new Error(
      allowPath
        ? `${name} must not contain credentials, query or fragment`
        : `${name} must be an https origin without credentials, path, query or fragment`,
    );
  }
  return parsed;
}

const rawBaseUrl = process.env.PHASE12_PUBLIC_BASE_URL?.trim();
if (!rawBaseUrl) throw new Error('PHASE12_PUBLIC_BASE_URL is required');
const baseUrl = parseHttpsOrigin('PHASE12_PUBLIC_BASE_URL', rawBaseUrl, true);

const rawUploadOrigin = process.env.PHASE12_UPLOAD_ORIGIN?.trim() ?? '';
const uploadOrigin = rawUploadOrigin
  ? parseHttpsOrigin('PHASE12_UPLOAD_ORIGIN', rawUploadOrigin, false)
  : null;

const rawOriginBaseUrl = process.env.PHASE12_ORIGIN_BASE_URL?.trim() ?? '';
const originBaseUrl = rawOriginBaseUrl
  ? parseHttpsOrigin('PHASE12_ORIGIN_BASE_URL', rawOriginBaseUrl, false)
  : null;

const originConnectHost = process.env.PHASE12_ORIGIN_CONNECT_HOST?.trim() || null;
const rawOriginPort = process.env.PHASE12_ORIGIN_PORT?.trim() || '';
const originPort = rawOriginPort
  ? /^\d+$/u.test(rawOriginPort)
    ? Number(rawOriginPort)
    : Number.NaN
  : Number.parseInt(
      originBaseUrl !== null ? originBaseUrl.port || '443' : baseUrl.port || '443',
      10,
    );
if (!Number.isSafeInteger(originPort) || originPort < 1 || originPort > 65_535) {
  throw new Error('PHASE12_ORIGIN_PORT must be an integer between 1 and 65535');
}

const rawRequirePqc = process.env.PHASE12_REQUIRE_PQC?.trim() ?? '';
if (rawRequirePqc !== '' && rawRequirePqc !== '0' && rawRequirePqc !== '1') {
  throw new Error('PHASE12_REQUIRE_PQC must be 0 or 1 when set');
}
const requirePqc = rawRequirePqc === '1';

const minimumCertificateDays = Number.parseInt(
  process.env.PHASE12_MINIMUM_CERTIFICATE_DAYS ?? '14',
  10,
);
if (!Number.isSafeInteger(minimumCertificateDays) || minimumCertificateDays < 1) {
  throw new Error('PHASE12_MINIMUM_CERTIFICATE_DAYS must be a positive integer');
}

const publicCaPath = process.env.PHASE12_PUBLIC_CA_FILE?.trim() || null;
const originCaPath = process.env.PHASE12_ORIGIN_CA_FILE?.trim() || publicCaPath;
const publicCa = publicCaPath !== null ? readFileSync(publicCaPath) : null;
const originCa = originCaPath !== null ? readFileSync(originCaPath) : null;

const addresses = await lookup(baseUrl.hostname, { all: true });
if (addresses.length === 0) throw new Error(`DNS returned no addresses for ${baseUrl.hostname}`);

type TlsEndpoint = {
  ca: Buffer | null;
  caPath: string | null;
  connectHost: string;
  label: string;
  origin: string;
  port: number;
  servername: string;
};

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

type VerifiedEdgeCertificate = EdgeCertificate & {
  minimumDays: number;
  remainingDays: number;
};

type OpenSslGroupObservation = {
  available: boolean;
  cipher: string | null;
  negotiatedGroup: string | null;
  opensslVersion: string | null;
  protocol: string | null;
};

type SegmentNegotiationReport = {
  classicalFallbackAccepted: boolean;
  connectHost: string;
  defaultClientObservation: OpenSslGroupObservation;
  hybridAccepted: boolean;
  label: string;
  origin: string;
  port: number;
  servername: string;
};

function probeTls(
  endpoint: TlsEndpoint,
  options: { ecdhCurve?: string; minVersion?: 'TLSv1.3' },
): Promise<EdgeCertificate> {
  return new Promise((resolve, reject) => {
    const socket = connect({
      host: endpoint.connectHost,
      port: endpoint.port,
      servername: endpoint.servername,
      ...(endpoint.ca !== null ? { ca: endpoint.ca } : {}),
      ...(options.minVersion ? { minVersion: options.minVersion } : {}),
      ...(options.ecdhCurve ? { ecdhCurve: options.ecdhCurve } : {}),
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

function observeDefaultNegotiatedGroup(endpoint: TlsEndpoint): OpenSslGroupObservation {
  const versionProbe = spawnSync('openssl', ['version'], { encoding: 'utf8', timeout: 3_000 });
  if (versionProbe.status !== 0) {
    return {
      available: false,
      cipher: null,
      negotiatedGroup: null,
      opensslVersion: null,
      protocol: null,
    };
  }
  const opensslVersion = versionProbe.stdout.trim();
  const arguments_ = [
    's_client',
    '-connect',
    `${endpoint.connectHost}:${String(endpoint.port)}`,
    '-servername',
    endpoint.servername,
    '-tls1_3',
    '-groups',
    'X25519MLKEM768:X25519:prime256v1',
    '-verify_return_error',
    '-verify_hostname',
    endpoint.servername,
    ...(endpoint.caPath !== null ? ['-CAfile', endpoint.caPath] : []),
  ];
  const probe = spawnSync('openssl', arguments_, {
    encoding: 'utf8',
    input: '',
    timeout: 7_000,
  });
  const combined = `${probe.stdout ?? ''}\n${probe.stderr ?? ''}`;
  if (probe.status !== 0) {
    return {
      available: false,
      cipher: null,
      negotiatedGroup: null,
      opensslVersion,
      protocol: null,
    };
  }
  const { cipher, negotiatedGroup, protocol } = parseSClientOutput(combined);
  return { available: true, cipher, negotiatedGroup, opensslVersion, protocol };
}

function verifyCertificate(label: string, certificate: EdgeCertificate): VerifiedEdgeCertificate {
  const validTo = Date.parse(certificate.validTo);
  if (!certificate.authorized || !Number.isFinite(validTo)) {
    throw new Error(`${label} certificate is not trusted or has an invalid expiration date`);
  }
  const remainingDays = Math.floor((validTo - Date.now()) / (24 * 60 * 60 * 1_000));
  if (remainingDays < minimumCertificateDays) {
    throw new Error(
      `${label} certificate expires in ${String(remainingDays)} days; at least ${String(minimumCertificateDays)} required`,
    );
  }
  return {
    ...certificate,
    minimumDays: minimumCertificateDays,
    remainingDays,
  };
}

function makeEndpoint(
  label: string,
  origin: URL,
  ca: Buffer | null,
  caPath: string | null,
  connectHostOverride?: string,
  portOverride?: number,
): TlsEndpoint {
  return {
    ca,
    caPath,
    connectHost: connectHostOverride ?? origin.hostname,
    label,
    origin: origin.origin,
    port: portOverride ?? Number.parseInt(origin.port || '443', 10),
    servername: origin.hostname,
  };
}

const publicEndpoint = makeEndpoint('Public', baseUrl, publicCa, publicCaPath);
const uploadEndpoint = uploadOrigin
  ? makeEndpoint('Upload', uploadOrigin, publicCa, publicCaPath)
  : null;
const originEndpoint =
  originBaseUrl !== null
    ? makeEndpoint(
        'Origin',
        originBaseUrl,
        originCa,
        originCaPath,
        originConnectHost ?? originBaseUrl.hostname,
        originPort,
      )
    : originConnectHost !== null
      ? makeEndpoint('Origin', baseUrl, originCa, originCaPath, originConnectHost, originPort)
      : null;

const certificate = verifyCertificate('Public', await probeTls(publicEndpoint, {}));
const uploadCertificate = uploadEndpoint
  ? verifyCertificate('Upload', await probeTls(uploadEndpoint, {}))
  : null;
const originCertificate = originEndpoint
  ? verifyCertificate('Origin', await probeTls(originEndpoint, {}))
  : null;

const probedEndpoints = [
  publicEndpoint,
  ...(uploadEndpoint ? [uploadEndpoint] : []),
  ...(originEndpoint ? [originEndpoint] : []),
];

const tlsNegotiation: SegmentNegotiationReport[] = await Promise.all(
  probedEndpoints.map(async (endpoint) => {
    const defaultClientObservation = observeDefaultNegotiatedGroup(endpoint);
    let hybridAccepted = false;
    try {
      const hybrid = await probeTls(endpoint, {
        minVersion: 'TLSv1.3',
        ecdhCurve: HYBRID_GROUP_NAME,
      });
      hybridAccepted = hybrid.authorized && hybrid.protocol === 'TLSv1.3';
    } catch (cause: unknown) {
      if (requirePqc) {
        throw new Error(
          `${HYBRID_GROUP_NAME} handshake failed for ${endpoint.label} (${endpoint.origin} via ${endpoint.connectHost}:${String(endpoint.port)})`,
          { cause },
        );
      }
    }

    if (requirePqc && !hybridAccepted) {
      throw new Error(`Expected verified TLS 1.3 with ${HYBRID_GROUP_NAME} for ${endpoint.origin}`);
    }
    if (
      requirePqc &&
      (!defaultClientObservation.available || defaultClientObservation.negotiatedGroup === null)
    ) {
      throw new Error(
        `Could not observe the negotiated TLS 1.3 group for ${endpoint.label} (${endpoint.origin}); OpenSSL 3.5+ s_client is required with PHASE12_REQUIRE_PQC=1`,
      );
    }
    if (requirePqc && defaultClientObservation.protocol !== 'TLSv1.3') {
      throw new Error(
        `Default client negotiated ${defaultClientObservation.protocol ?? 'an unknown protocol'} instead of TLSv1.3 for ${endpoint.label} (${endpoint.origin})`,
      );
    }
    if (
      requirePqc &&
      defaultClientObservation.negotiatedGroup !== null &&
      !defaultClientObservation.negotiatedGroup.toUpperCase().includes('MLKEM')
    ) {
      throw new Error(
        `Default TLS 1.3 client negotiated non-hybrid group ${defaultClientObservation.negotiatedGroup} for ${endpoint.label} (${endpoint.origin})`,
      );
    }

    let classicalFallbackAccepted = false;
    try {
      const classical = await probeTls(endpoint, {
        minVersion: 'TLSv1.3',
        ecdhCurve: CLASSICAL_TLS_GROUPS,
      });
      classicalFallbackAccepted = classical.authorized && classical.protocol === 'TLSv1.3';
    } catch {
      classicalFallbackAccepted = false;
    }

    return {
      classicalFallbackAccepted,
      connectHost: endpoint.connectHost,
      defaultClientObservation,
      hybridAccepted,
      label: endpoint.label,
      origin: endpoint.origin,
      port: endpoint.port,
      servername: endpoint.servername,
    };
  }),
);

const hybridTls = requirePqc
  ? tlsNegotiation.map((entry) => ({
      origin: entry.origin,
      label: entry.label,
      protocol: entry.defaultClientObservation.protocol,
      group: entry.defaultClientObservation.negotiatedGroup,
    }))
  : [];

async function probeRoute(path: string): Promise<{
  ok: boolean;
  path: string;
  status: number;
  strictTransportSecurity: string | null;
}> {
  const target = new URL(path, baseUrl);
  if (publicCa === null) {
    const response = await fetch(target, {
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
  }

  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (action: () => void): void => {
      if (settled) return;
      settled = true;
      clearTimeout(deadline);
      action();
    };
    const outgoing = httpsRequest(
      {
        ca: publicCa,
        ecdhCurve: HYBRID_EXTERNAL_TLS_GROUPS,
        hostname: target.hostname,
        method: 'GET',
        minVersion: 'TLSv1.3',
        path: `${target.pathname}${target.search}`,
        port: Number.parseInt(target.port || '443', 10),
        rejectUnauthorized: true,
        servername: target.hostname,
      },
      (response) => {
        response.resume();
        response.once('end', () => {
          const status = response.statusCode ?? 0;
          const hstsHeader = response.headers['strict-transport-security'];
          const strictTransportSecurity =
            typeof hstsHeader === 'string'
              ? hstsHeader
              : Array.isArray(hstsHeader)
                ? hstsHeader.join(', ')
                : null;
          finish(() =>
            resolve({
              ok: status >= 200 && status < 300,
              path,
              status,
              strictTransportSecurity,
            }),
          );
        });
        response.once('error', (error) => finish(() => reject(error)));
      },
    );
    const deadline = setTimeout(() => {
      const timeoutError = new Error(`Route probe timed out: ${path}`);
      outgoing.destroy(timeoutError);
      finish(() => reject(timeoutError));
    }, 7_000);
    outgoing.once('error', (error) => finish(() => reject(error)));
    outgoing.end();
  });
}

const routes = ['/health', '/api/health/ready', '/api/auth/get-session', '/llm/health'] as const;
const routeResults = await Promise.all(routes.map((path) => probeRoute(path)));

const passed =
  routeResults.every(({ ok, strictTransportSecurity }) => ok && strictTransportSecurity !== null) &&
  certificate.authorized &&
  (uploadCertificate === null || uploadCertificate.authorized) &&
  (originCertificate === null || originCertificate.authorized) &&
  tlsNegotiation.every(
    ({ classicalFallbackAccepted, hybridAccepted }) =>
      classicalFallbackAccepted && (!requirePqc || hybridAccepted),
  );

const report = {
  schemaVersion: 1,
  phase: '12',
  baseUrl: baseUrl.origin,
  dns: addresses.map(({ address, family }) => ({ address, family })),
  certificate,
  ...(uploadCertificate === null ? {} : { uploadCertificate }),
  ...(originCertificate === null ? {} : { originCertificate }),
  hybridTls,
  tlsNegotiation,
  routes: routeResults,
  passed,
  capturedAt: new Date().toISOString(),
};
const serialized = `${JSON.stringify(report, null, 2)}\n`;
const outputPath = process.env.PHASE12_EVIDENCE_FILE;
if (outputPath) writeFileSync(outputPath, serialized, { mode: 0o600 });
process.stdout.write(serialized);
if (!passed) process.exitCode = 1;
