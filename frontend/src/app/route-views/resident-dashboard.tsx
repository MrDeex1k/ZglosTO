import { ResidentDashboard } from '../../components/ResidentDashboard';
import { useAppRouteState } from '../app-route-state';
import { getUserDisplayName, type AuthenticatedRouteUser } from '../router-auth';

export function ResidentDashboardRouteView({
  viewer,
}: Readonly<{ viewer: AuthenticatedRouteUser }>) {
  const state = useAppRouteState();

  return (
    <ResidentDashboard
      navigation={state.navigation}
      isReportDialogOpen={state.isReportDialogOpen}
      onReportDialogOpenChange={state.setIsReportDialogOpen}
      reporterEmail={state.userEmail}
      userDisplayName={getUserDisplayName(viewer)}
      isEmailVerified={viewer.emailVerified}
      incidents={state.residentIncidents}
      pagination={state.residentPagination}
      onIncidentClick={state.openIncident}
      selectedIncident={state.selectedIncident}
      isOpen={state.isDetailsDialogOpen}
      onOpenChange={state.setIsDetailsDialogOpen}
    />
  );
}
