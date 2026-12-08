import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { connect } from 'node:tls';
import { describe, expect, it } from 'vitest';
import { createBackendHttpsOptions, resolveBackendTlsFiles } from './server-tls.ts';

describe('backend internal TLS configuration', () => {
  it('defaults to HTTP in development and requires TLS certificate files in production', () => {
    expect(resolveBackendTlsFiles({})).toBeNull();
    expect(
      resolveBackendTlsFiles({ NODE_ENV: 'production', SERVICE_NAME: 'media_worker' }),
    ).toBeNull();
    expect(() => resolveBackendTlsFiles({ NODE_ENV: 'production' })).toThrow(
      'BACKEND_TLS_CERT_PATH and BACKEND_TLS_KEY_PATH are required',
    );
    expect(() =>
      resolveBackendTlsFiles({ BACKEND_TLS_CERT_PATH: '/run/secrets/backend.crt' }),
    ).toThrow('must both be configured together');
    expect(
      resolveBackendTlsFiles({
        BACKEND_TLS_CERT_PATH: '/run/secrets/backend.crt',
        BACKEND_TLS_KEY_PATH: '/run/secrets/backend.key',
        NODE_ENV: 'production',
      }),
    ).toEqual({
      certificatePath: '/run/secrets/backend.crt',
      privateKeyPath: '/run/secrets/backend.key',
    });
  });

  it('serves verified TLS 1.3 with hybrid X25519MLKEM768 and classical fallback', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'zglosto-backend-tls-'));
    const certPath = join(directory, 'backend.crt');
    const keyPath = join(directory, 'backend.key');
    try {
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
          '1',
          '-subj',
          '/CN=backend',
          '-addext',
          'subjectAltName=DNS:backend,DNS:localhost,IP:127.0.0.1',
        ],
        { stdio: 'ignore' },
      );

      const options = createBackendHttpsOptions({
        BACKEND_TLS_CERT_PATH: certPath,
        BACKEND_TLS_KEY_PATH: keyPath,
        NODE_ENV: 'production',
      });
      expect(options).not.toBeNull();

      const server = createServer(options!, (_request, response) => {
        response.writeHead(200, { 'content-type': 'application/json' });
        response.end('{"status":"ok"}');
      });
      await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
      try {
        const address = server.address();
        if (address === null || typeof address === 'string') {
          throw new Error('Expected TCP address');
        }
        const ca = readFileSync(certPath);
        for (const ecdhCurve of ['X25519MLKEM768', 'X25519:P-256']) {
          const protocol = await new Promise<string | null>((resolve, reject) => {
            const socket = connect({
              ca,
              ecdhCurve,
              host: '127.0.0.1',
              minVersion: 'TLSv1.3',
              port: address.port,
              rejectUnauthorized: true,
              servername: 'backend',
            });
            socket.once('secureConnect', () => {
              const negotiatedProtocol = socket.getProtocol();
              socket.end();
              resolve(negotiatedProtocol);
            });
            socket.once('error', reject);
          });
          expect(protocol).toBe('TLSv1.3');
        }
      } finally {
        await new Promise<void>((resolve) => server.close(() => resolve()));
      }
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });
});
