import type { QueryClient } from '@tanstack/react-query';
import type { UserRole } from '@zglosto/contracts';

import {
  adminIncidentsQueryOptions,
  adminIncidentStatisticsQueryOptions,
  residentIncidentsQueryOptions,
  serviceIncidentsQueryOptions,
  serviceIncidentStatisticsQueryOptions,
} from '../queries/incidents';
import { requireUserRole, type AuthenticatedRouteUser } from './router-auth';

export async function ensureDashboardIncidentData(
  queryClient: QueryClient,
  user: AuthenticatedRouteUser,
  expectedRole: UserRole,
): Promise<void> {
  requireUserRole(user, expectedRole);

  switch (expectedRole) {
    case 'admin':
      await Promise.all([
        queryClient.ensureQueryData(adminIncidentStatisticsQueryOptions(user.email)),
        queryClient.ensureInfiniteQueryData(adminIncidentsQueryOptions(user.email)),
      ]);
      return;
    case 'mieszkaniec':
      await queryClient.ensureInfiniteQueryData(residentIncidentsQueryOptions(user.email));
      return;
    case 'sluzby':
      await Promise.all([
        queryClient.ensureInfiniteQueryData(
          serviceIncidentsQueryOptions(user.email, user.serviceKey),
        ),
        queryClient.ensureQueryData(
          serviceIncidentStatisticsQueryOptions(user.email, user.serviceKey),
        ),
      ]);
  }
}
