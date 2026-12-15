import { readFileSync } from 'node:fs';
import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { HYBRID_INTERNAL_TLS_GROUPS } from '@zglosto/contracts';

const port = Number(process.env.BACKEND_PORT?.trim() || '3000');
if (!Number.isInteger(port) || port < 1 || port > 65_535) {
  throw new Error('BACKEND_PORT must be an integer between 1 and 65535');
}

const path = process.argv.includes('--live') ? '/health/live' : '/health/ready';
const tlsCaPath = process.env.BACKEND_TLS_CA_PATH?.trim() || null;
const tlsServerName = process.env.BACKEND_TLS_SERVER_NAME?.trim() || 'backend';
const tlsConfigured =
  tlsCaPath !== null ||
  Boolean(process.env.BACKEND_TLS_CERT_PATH?.trim()) ||
  Boolean(process.env.BACKEND_TLS_KEY_PATH?.trim());

if (tlsConfigured && tlsCaPath === null) {
  throw new Error('BACKEND_TLS_CA_PATH is required for verified HTTPS backend healthchecks');
}

await new Promise<void>((resolve, reject) => {
  const handleResponse = (incoming: import('node:http').IncomingMessage): void => {
    const chunks: Buffer[] = [];
    incoming.on('data', (chunk: Buffer) => chunks.push(chunk));
    incoming.on('end', () => {
      const body = Buffer.concat(chunks).toString('utf8');
      if (incoming.statusCode !== 200) {
        reject(new Error(`Backend healthcheck returned ${incoming.statusCode ?? 0}: ${body}`));
        return;
      }
      process.stdout.write(body);
      resolve();
    });
    incoming.on('error', reject);
  };

  const outgoing =
    tlsCaPath !== null
      ? httpsRequest(
          {
            ca: readFileSync(tlsCaPath),
            ecdhCurve: HYBRID_INTERNAL_TLS_GROUPS,
            hostname: '127.0.0.1',
            method: 'GET',
            minVersion: 'TLSv1.3',
            path,
            port,
            rejectUnauthorized: true,
            servername: tlsServerName,
            timeout: 4_000,
          },
          handleResponse,
        )
      : httpRequest(
          {
            hostname: '127.0.0.1',
            method: 'GET',
            path,
            port,
            timeout: 4_000,
          },
          handleResponse,
        );

  outgoing.setTimeout(4_000, () => {
    outgoing.destroy(new Error('Backend healthcheck timed out'));
  });
  outgoing.on('error', reject);
  outgoing.end();
});
