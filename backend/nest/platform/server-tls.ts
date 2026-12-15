import { readFileSync } from 'node:fs';
import { HYBRID_INTERNAL_TLS_GROUPS } from '@zglosto/contracts';

export interface BackendHttpsOptions {
  cert: Buffer;
  ecdhCurve: string;
  key: Buffer;
  minVersion: 'TLSv1.3';
}

export interface BackendTlsFiles {
  certificatePath: string;
  privateKeyPath: string;
}

export function resolveBackendTlsFiles(environment: NodeJS.ProcessEnv): BackendTlsFiles | null {
  const certificatePath = environment.BACKEND_TLS_CERT_PATH?.trim() || null;
  const privateKeyPath = environment.BACKEND_TLS_KEY_PATH?.trim() || null;
  const nodeEnv = environment.NODE_ENV?.trim() || 'development';
  const serviceName = environment.SERVICE_NAME?.trim() || 'backend';

  if (certificatePath === null && privateKeyPath === null) {
    if (nodeEnv === 'production' && serviceName === 'backend') {
      throw new Error(
        'BACKEND_TLS_CERT_PATH and BACKEND_TLS_KEY_PATH are required when NODE_ENV=production',
      );
    }
    return null;
  }

  if (certificatePath === null || privateKeyPath === null) {
    throw new Error(
      'BACKEND_TLS_CERT_PATH and BACKEND_TLS_KEY_PATH must both be configured together',
    );
  }

  return { certificatePath, privateKeyPath };
}

export function createBackendHttpsOptions(
  environment: NodeJS.ProcessEnv,
): BackendHttpsOptions | null {
  const files = resolveBackendTlsFiles(environment);
  if (files === null) {
    return null;
  }

  return {
    cert: readFileSync(files.certificatePath),
    ecdhCurve: HYBRID_INTERNAL_TLS_GROUPS,
    key: readFileSync(files.privateKeyPath),
    minVersion: 'TLSv1.3',
  };
}
