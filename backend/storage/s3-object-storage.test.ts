import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { HYBRID_INTERNAL_TLS_GROUPS } from '@zglosto/contracts';
import { S3ObjectStorage } from './s3-object-storage.ts';

function generateSelfSignedCert(
  directory: string,
  commonName: string,
): {
  certPath: string;
  keyPath: string;
} {
  const certPath = join(directory, `${commonName}.crt`);
  const keyPath = join(directory, `${commonName}.key`);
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
      `/CN=${commonName}`,
      '-addext',
      `subjectAltName=DNS:${commonName},DNS:localhost,IP:127.0.0.1`,
    ],
    { stdio: 'ignore' },
  );
  return { certPath, keyPath };
}

describe('S3ObjectStorage custom TLS CA verification', () => {
  it('verifies a local HTTPS S3 endpoint against S3_TLS_CA_PATH and rejects an untrusted CA', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'zglosto-s3-tls-'));
    try {
      const serverCert = generateSelfSignedCert(directory, 'localhost');
      const foreignCert = generateSelfSignedCert(directory, 'foreign');

      const server = createServer(
        {
          cert: readFileSync(serverCert.certPath),
          ecdhCurve: HYBRID_INTERNAL_TLS_GROUPS,
          key: readFileSync(serverCert.keyPath),
          minVersion: 'TLSv1.3',
        },
        (request, response) => {
          if (request.method === 'HEAD') {
            response.writeHead(200);
            response.end();
            return;
          }
          response.writeHead(404);
          response.end();
        },
      );
      await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
      try {
        const address = server.address();
        if (address === null || typeof address === 'string') {
          throw new Error('Expected TCP address');
        }
        const endpoint = `https://localhost:${String(address.port)}`;
        const trustedStorage = new S3ObjectStorage({
          accessKeyId: 'test-access-key',
          autoCreateBucket: false,
          bucket: 'zglosto-test',
          endpoint,
          forcePathStyle: true,
          objectPrefix: 'incidents',
          publicEndpoint: 'https://uploads.example.test',
          region: 'eu-central-1',
          secretAccessKey: 'test-secret-key',
          tlsCaPath: serverCert.certPath,
          uploadExpirySeconds: 300,
        });
        const untrustedStorage = new S3ObjectStorage({
          accessKeyId: 'test-access-key',
          autoCreateBucket: false,
          bucket: 'zglosto-test',
          endpoint,
          forcePathStyle: true,
          objectPrefix: 'incidents',
          publicEndpoint: 'https://uploads.example.test',
          region: 'eu-central-1',
          secretAccessKey: 'test-secret-key',
          tlsCaPath: foreignCert.certPath,
          uploadExpirySeconds: 300,
        });
        try {
          await expect(trustedStorage.checkReadiness()).resolves.toBeUndefined();
          await expect(untrustedStorage.checkReadiness()).rejects.toThrow();
        } finally {
          await trustedStorage.close();
          await untrustedStorage.close();
        }
      } finally {
        await new Promise<void>((resolve) => server.close(() => resolve()));
      }
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  });
});

describe('S3ObjectStorage presigned uploads', () => {
  it('does not sign a checksum of the empty body', async () => {
    const storage = new S3ObjectStorage({
      accessKeyId: 'test-access-key',
      autoCreateBucket: false,
      bucket: 'zglosto-test',
      endpoint: 'http://storage.example',
      forcePathStyle: true,
      objectPrefix: '',
      publicEndpoint: 'http://storage.example',
      region: 'us-east-1',
      secretAccessKey: 'test-secret-key',
      tlsCaPath: null,
      uploadExpirySeconds: 60,
    });
    try {
      const upload = await storage.createPresignedUpload({
        checksumSha256: 'a'.repeat(64),
        contentType: 'image/png',
        expiresInSeconds: 60,
        objectKey: 'incidents/photo',
        sizeBytes: 5,
      });
      const names = [...new URL(upload.uploadUrl).searchParams.keys()];
      expect(names.filter((name) => /checksum/i.test(name))).toEqual([]);
    } finally {
      await storage.close();
    }
  });
});
