import { ServiceDashboard } from '../../components/ServiceDashboard';
import { useAppRouteState } from '../app-route-state';
import { getUserDisplayName, type AuthenticatedRouteUser } from '../router-auth';

export function ServiceDashboardRouteView({
  viewer,
}: Readonly<{ viewer: AuthenticatedRouteUser }>) {
  const state = useAppRouteState();

  return (
    <ServiceDashboard
      navigation={state.navigation}
      userDisplayName={getUserDisplayName(viewer)}
      serviceKey={viewer.serviceKey}
      incidents={state.serviceIncidents}
      pagination={state.servicePagination}
      statistics={state.serviceStatistics}
      statusFilter={state.serviceStatusFilter}
      onStatusFilterChange={state.setServiceStatusFilter}
    />
  );
}
