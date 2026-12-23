import { Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { Incident } from '../types/incident';
import { AppShell, type NavigationProps } from './AppShell';
import { StreetSignFigure } from './hairline/StreetSignFigure';
import { IncidentCard, IncidentListMessage, IncidentSheet } from './IncidentCard';
import { IncidentDetailsDialog } from './IncidentDetailsDialog';
import { IncidentPageControls, type IncidentPagination } from './IncidentPageControls';
import { ReportIncidentDialog } from './ReportIncidentDialog';
import { Button } from './ui/button';
import { UserSummaryCard } from './UserSummaryCard';

interface ResidentDashboardProps {
  selectedIncident: Incident | null;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  navigation: NavigationProps;
  isReportDialogOpen: boolean;
  onReportDialogOpenChange: (open: boolean) => void;
  reporterEmail: string;
  userDisplayName: string;
  isEmailVerified: boolean;
  incidents: Incident[];
  pagination: IncidentPagination;
  onIncidentClick: (incident: Incident) => void;
}

export function ResidentDashboard({
  navigation,
  isReportDialogOpen,
  onReportDialogOpenChange,
  reporterEmail,
  userDisplayName,
  isEmailVerified,
  incidents,
  pagination,
  onIncidentClick,
  selectedIncident,
  isOpen,
  onOpenChange,
}: ResidentDashboardProps) {
  const { t } = useTranslation();
  const isEmpty = incidents.length === 0 && !pagination.isPending && !pagination.isLoadingError;

  return (
    <AppShell navigation={navigation}>
      <main className="container mx-auto flex-1 px-4 pt-8 pb-6 lg:py-14">
        <div className="mx-auto max-w-4xl">
          <h1 className="mb-3 text-foreground">{t(($) => $.dashboard.residentTitle)}</h1>
          <UserSummaryCard displayName={userDisplayName} serviceLabel={null} />
          {!isEmailVerified && (
            <p className="mb-8 border-t-2 border-warning pt-3 text-warning-foreground">
              {t(($) => $.dashboard.verifyEmail)}
            </p>
          )}
          <section aria-labelledby="resident-incidents-heading" className="mb-2 lg:mb-8">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <h2 id="resident-incidents-heading" className="text-foreground">
                {t(($) => $.dashboard.yourIncidents)}
              </h2>
              {incidents.length > 0 && (
                <Button size="lg" onClick={() => onReportDialogOpenChange(true)}>
                  <Plus data-icon="inline-start" aria-hidden="true" />
                  {t(($) => $.dashboard.reportNew)}
                </Button>
              )}
            </div>
            {isEmpty ? (
              <IncidentListMessage>
                <StreetSignFigure className="-mt-4 mb-2 max-w-72" />
                <p className="text-muted-foreground">{t(($) => $.dashboard.residentEmpty)}</p>
                <Button size="xl" className="mt-5" onClick={() => onReportDialogOpenChange(true)}>
                  <Plus data-icon="inline-start" aria-hidden="true" />
                  {t(($) => $.dashboard.reportFirst)}
                </Button>
              </IncidentListMessage>
            ) : incidents.length > 0 ? (
              <IncidentSheet>
                {incidents.map((incident) => (
                  <IncidentCard
                    key={incident.id}
                    incident={incident}
                    onClick={() => onIncidentClick(incident)}
                  />
                ))}
              </IncidentSheet>
            ) : null}
            <IncidentPageControls pagination={pagination} />
          </section>
        </div>
      </main>
      <IncidentDetailsDialog
        incident={selectedIncident}
        open={isOpen}
        onOpenChange={onOpenChange}
      />
      <ReportIncidentDialog
        open={isReportDialogOpen}
        onOpenChange={onReportDialogOpenChange}
        reporterEmail={reporterEmail}
      />
    </AppShell>
  );
}
