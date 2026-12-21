import { QueryClient } from '@tanstack/react-query';
import { expect, test, vi } from 'vitest';

import { ApiResponseError } from '../services/api';
import { createAppQueryClient, shouldRetryQuery } from './query-client';

test.each([400, 401, 403, 404, 429, 499])('does not retry an HTTP %i response', (status) => {
  expect(shouldRetryQuery(0, new ApiResponseError(status))).toBe(false);
});

test.each([
  ['a 500 response', new ApiResponseError(500)],
  ['a 503 response', new ApiResponseError(503)],
  ['a network failure', new TypeError('Failed to fetch')],
])('retries %s once', (_name, error) => {
  expect(shouldRetryQuery(0, error)).toBe(true);
  expect(shouldRetryQuery(1, error)).toBe(false);
});

test('the application client applies the retry policy to queries', async () => {
  const client: QueryClient = createAppQueryClient();
  const queryFn = vi.fn().mockRejectedValue(new ApiResponseError(404));

  await expect(
    client.fetchQuery({
      queryKey: ['missing'],
      queryFn,
      retry: client.getDefaultOptions().queries?.retry ?? false,
    }),
  ).rejects.toThrow();

  expect(queryFn).toHaveBeenCalledOnce();
  client.clear();
});
