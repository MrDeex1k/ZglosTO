import { readFileSync } from 'node:fs';
import {
  createSecureServer as createServer,
  type Http2ServerRequest,
  type Http2ServerResponse,
} from 'node:http2';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { TLSSocket } from 'node:tls';
import { X509Certificate } from 'node:crypto';
import { getRequestListener } from '@hono/node-server';
import { HYBRID_INTERNAL_TLS_GROUPS } from '@zglosto/contracts';

import type { MtlsEnvironment } from './env.ts';

type AuthorizationFetch = Parameters<typeof getRequestListener>[0];

function certificateIdentity(request: IncomingMessage | Http2ServerRequest): string | null {
  const socket = request.socket;
  if (!(socket instanceof TLSSocket) || !socket.authorized) return null;

  const peerCertificate = socket.getPeerCertificate();
  if (!peerCertificate.raw) return null;

  const subjectAlternativeName = new X509Certificate(peerCertificate.raw).subjectAltName || '';
  const identities = subjectAlternativeName
    .split(',')
    .map((value) => value.trim())
    .filter((value) => value.startsWith('URI:'))
    .map((value) => value.slice('URI:'.length));

  return identities.length === 1 ? (identities[0] ?? null) : null;
}

function permittedPath(identity: string, path: string, environment: MtlsEnvironment): boolean {
  if (identity === environment.backendIdentity) {
    return (
      path === '/api/verify-session' ||
      path === '/health' ||
      path === '/health/live' ||
      path === '/health/ready'
    );
  }

  if (identity === environment.healthcheckIdentity) {
    return path === '/health' || path === '/health/live' || path === '/health/ready';
  }

  if (identity === environment.nginxIdentity) {
    return path === '/api/auth' || path.startsWith('/api/auth/');
  }

  return false;
}

function rejectIdentity(response: ServerResponse | Http2ServerResponse): void {
  const body = JSON.stringify({ error: 'Forbidden workload identity' });
  response.statusCode = 403;
  for (const [name, value] of Object.entries({
    'content-type': 'application/json; charset=UTF-8',
    'content-length': Buffer.byteLength(body).toString(),
    'cache-control': 'no-store',
  }))
    response.setHeader(name, value);
  response.end(body);
}

export function startMtlsAuthorizationServer(
  fetch: AuthorizationFetch,
  environment: MtlsEnvironment,
): ReturnType<typeof createServer> {
  const requestListener = getRequestListener(fetch);
  // Bun exposes the verified peer certificate through this HTTP/1-compatible TLS listener.
  const server = createServer(
    {
      key: readFileSync(environment.privateKeyPath),
      cert: readFileSync(environment.certificatePath),
      ca: readFileSync(environment.caPath),
      requestCert: true,
      rejectUnauthorized: true,
      allowHTTP1: true,
      ALPNProtocols: ['http/1.1'],
      minVersion: 'TLSv1.3',
      ecdhCurve: HYBRID_INTERNAL_TLS_GROUPS,
    },
    (request, response) => {
      const identity = certificateIdentity(request);
      let path: string;
      try {
        path = new URL(request.url ?? '/', 'https://authorization').pathname;
      } catch {
        response.statusCode = 400;
        response.setHeader('content-type', 'application/json; charset=UTF-8');
        response.end(JSON.stringify({ error: 'Invalid request URL' }));
        return;
      }
      if (identity === null || !permittedPath(identity, path, environment)) {
        rejectIdentity(response);
        return;
      }

      void requestListener(request, response);
    },
  );

  server.listen(environment.port, '0.0.0.0', () => {
    process.stdout.write(
      `${JSON.stringify({
        event: 'authorization.mtls.started',
        level: 'info',
        port: environment.port,
        service: 'authorization',
        timestamp: new Date().toISOString(),
      })}\n`,
    );
  });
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
