import { HomeView } from '../../components/HomeView';
import { useAppRouteState } from '../app-route-state';

export function HomeRouteView() {
  const state = useAppRouteState();

  return (
    <HomeView
      navigation={state.navigation}
      isReportDialogOpen={state.isReportDialogOpen}
      onReportDialogOpenChange={state.setIsReportDialogOpen}
      reporterEmail={state.isLoggedIn ? state.userEmail : null}
      onOpenHistory={state.navigation.onDashboardClick}
      onSignIn={state.navigateToLogin}
      incidents={state.incidents}
      visibleCount={state.visibleIncidents}
      isLoading={state.isLoadingIncidents}
      error={state.incidentsError}
      onRetry={state.retryIncidents}
      onShowMore={state.showAllVisibleIncidents}
      onIncidentClick={state.openIncident}
      selectedIncident={state.selectedIncident}
      isOpen={state.isDetailsDialogOpen}
      onOpenChange={state.setIsDetailsDialogOpen}
    />
  );
}
