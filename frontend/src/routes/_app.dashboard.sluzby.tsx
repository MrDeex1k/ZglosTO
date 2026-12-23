import { createFileRoute } from '@tanstack/react-router';

import { ensureDashboardIncidentData } from '../app/dashboard-query-options';
import { requireUserRole } from '../app/router-auth';
import { ServiceDashboardRouteView } from '../app/route-views/service-dashboard';
import { IncidentRouteError } from '../components/IncidentRouteError';

export const Route = createFileRoute('/_app/dashboard/sluzby')({
  beforeLoad: ({ context }) => {
    requireUserRole(context.authenticatedUser, 'sluzby');
  },
  loader: async ({ context }) => {
    await ensureDashboardIncidentData(context.queryClient, context.authenticatedUser, 'sluzby');
    return { viewer: context.authenticatedUser };
  },
  errorComponent: IncidentRouteError,
  head: () => ({
    meta: [{ title: 'Panel służby | ZglosTO' }],
  }),
  component: ServiceDashboardRoute,
});

function ServiceDashboardRoute() {
  const { viewer } = Route.useLoaderData();
  return <ServiceDashboardRouteView viewer={viewer} />;
}
