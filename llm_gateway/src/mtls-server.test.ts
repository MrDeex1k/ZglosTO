import { expect, test, vi } from 'vitest';
import type { LlmGatewayEnvironment } from './environment.ts';
import { closeMtlsServer, permittedGatewayPath } from './mtls-server.ts';

const environment = {
  backendIdentity: 'spiffe://zglosto.local/workload/backend',
  healthcheckIdentity: 'spiffe://zglosto.local/workload/llm-gateway-healthcheck',
  kedaIdentity: 'spiffe://zglosto.local/workload/keda-http-interceptor',
  nginxIdentity: 'spiffe://zglosto.local/workload/nginx',
} as LlmGatewayEnvironment;

test('limits each workload identity to its required gateway paths', () => {
  expect(permittedGatewayPath(environment.backendIdentity, '/classify-incident', environment)).toBe(
    true,
  );
  expect(permittedGatewayPath(environment.backendIdentity, '/health', environment)).toBe(false);
  expect(permittedGatewayPath(environment.kedaIdentity, '/classify-incident', environment)).toBe(
    true,
  );
  expect(permittedGatewayPath(environment.nginxIdentity, '/classify-incident', environment)).toBe(
    false,
  );
  expect(permittedGatewayPath(environment.nginxIdentity, '/health', environment)).toBe(true);
});

test('closes gracefully and stops waiting for a hung connection at the limit', async () => {
  vi.useFakeTimers();
  try {
    let finishClose: () => void = () => {};
    const server = {
      close: vi.fn((callback: () => void) => {
        finishClose = callback;
      }),
      closeAllConnections: vi.fn(),
      closeIdleConnections: vi.fn(),
    };

    const drained = closeMtlsServer(server, 10_000);
    expect(server.closeIdleConnections).toHaveBeenCalledOnce();
    finishClose();
    await drained;
    expect(vi.getTimerCount()).toBe(0);
    expect(server.closeAllConnections).not.toHaveBeenCalled();

    const forced = closeMtlsServer(server, 10_000);
    await vi.advanceTimersByTimeAsync(10_000);
    await forced;
    expect(server.closeAllConnections).toHaveBeenCalledOnce();
  } finally {
    vi.useRealTimers();
  }
});
