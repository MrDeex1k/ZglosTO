import { X509Certificate } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  createSecureServer as createServer,
  type Http2ServerRequest,
  type Http2ServerResponse,
} from 'node:http2';
import { TLSSocket } from 'node:tls';
import { getRequestListener } from '@hono/node-server';
import { HYBRID_INTERNAL_TLS_GROUPS } from '@zglosto/contracts';
import type { LlmGatewayEnvironment } from './environment.ts';

type GatewayFetch = Parameters<typeof getRequestListener>[0];

function certificateIdentity(request: IncomingMessage | Http2ServerRequest): string | null {
  const socket = request.socket;
  if (!(socket instanceof TLSSocket) || !socket.authorized) return null;
  const peerCertificate = socket.getPeerCertificate();
  if (!peerCertificate.raw) return null;
  const identities = (new X509Certificate(peerCertificate.raw).subjectAltName || '')
    .split(',')
    .map((value) => value.trim())
    .filter((value) => value.startsWith('URI:'))
    .map((value) => value.slice('URI:'.length));
  return identities.length === 1 ? (identities[0] ?? null) : null;
}

export function permittedGatewayPath(
  identity: string,
  path: string,
  environment: LlmGatewayEnvironment,
): boolean {
  if (identity === environment.backendIdentity || identity === environment.kedaIdentity) {
    return path === '/classify-incident';
  }
  if (identity === environment.nginxIdentity || identity === environment.healthcheckIdentity) {
    return path === '/health' || path === '/health/live' || path === '/health/ready';
  }
  return false;
}

function rejectIdentity(response: ServerResponse | Http2ServerResponse): void {
  const body = JSON.stringify({ error: 'forbidden_workload_identity' });
  response.statusCode = 403;
  for (const [name, value] of Object.entries({
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(body).toString(),
    'content-type': 'application/json; charset=UTF-8',
  }))
    response.setHeader(name, value);
  response.end(body);
}

export function startMtlsGatewayServer(
  fetch: GatewayFetch,
  environment: LlmGatewayEnvironment,
): ReturnType<typeof createServer> {
  const requestListener = getRequestListener(fetch);
  // Bun exposes the verified peer certificate through this HTTP/1-compatible TLS listener.
  const server = createServer(
    {
      ca: readFileSync(environment.tlsCaPath),
      cert: readFileSync(environment.tlsCertificatePath),
      key: readFileSync(environment.tlsPrivateKeyPath),
      allowHTTP1: true,
      ALPNProtocols: ['http/1.1'],
      minVersion: 'TLSv1.3',
      ecdhCurve: HYBRID_INTERNAL_TLS_GROUPS,
      rejectUnauthorized: true,
      requestCert: true,
    },
    (request, response) => {
      const identity = certificateIdentity(request);
      let path: string;
      try {
        path = new URL(request.url ?? '/', 'https://llm-gateway').pathname;
      } catch {
        response.statusCode = 400;
        response.setHeader('content-type', 'application/json; charset=UTF-8');
        response.end(JSON.stringify({ error: 'invalid_request_url' }));
        return;
      }
      if (identity === null || !permittedGatewayPath(identity, path, environment)) {
        rejectIdentity(response);
        return;
      }
      void requestListener(request, response);
    },
  );
  server.listen(environment.port, '0.0.0.0');
  return server;
}

interface ClosableServer {
  close(callback: () => void): unknown;
  closeAllConnections?(): void;
  closeIdleConnections?(): void;
}

/** Stops accepting connections and waits for active requests, but never longer than the limit. */
export function closeMtlsServer(server: ClosableServer, timeoutMs = 10_000): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      // Bun does not implement this for HTTP/2 servers, so callers must still exit explicitly.
      server.closeAllConnections?.();
      resolve();
    }, timeoutMs);
    server.close(() => {
      clearTimeout(timer);
      resolve();
    });
    server.closeIdleConnections?.();
  });
}
