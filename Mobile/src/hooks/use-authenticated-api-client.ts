import { fetch as expoFetch } from 'expo/fetch';

import { createAuthenticatedFetch } from '@/api/authenticated-fetch';
import { type ApiClient, createApiClient } from '@/api/client';
import { useSession } from '@/auth/session-provider';

export function useAuthenticatedApiClient(origin: string, authenticated = true): ApiClient {
  const { getCookie, handleForbidden, handleUnauthorized } = useSession();
  const fetcher = authenticated
    ? createAuthenticatedFetch({
        fetcher: expoFetch,
        getCookie,
        onForbidden: handleForbidden,
        onUnauthorized: handleUnauthorized,
      })
    : expoFetch;
  return createApiClient({ fetcher, origin });
}
