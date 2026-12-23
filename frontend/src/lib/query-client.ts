import { QueryClient } from '@tanstack/react-query';

import { ApiResponseError } from '../services/api';

export function shouldRetryQuery(failureCount: number, error: Error): boolean {
  const isClientError =
    error instanceof ApiResponseError && error.status >= 400 && error.status < 500;
  return failureCount < 1 && !isClientError;
}

export function createAppQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        gcTime: 10 * 60_000,
        retry: shouldRetryQuery,
        refetchOnWindowFocus: true,
      },
      mutations: {
        retry: false,
      },
    },
  });
}
