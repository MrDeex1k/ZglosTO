import type { IncidentStatusCode, ServiceIncidentStatisticsItem } from '@zglosto/contracts';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { getServiceLabel } from '../config/services';
import { getCurrentLocale } from '../i18n';
import type { ServiceIncident } from '../types/incident';
import { AppShell, type NavigationProps } from './AppShell';
import { StreetSignFigure } from './hairline/StreetSignFigure';
import { IncidentCard, IncidentListMessage, IncidentSheet } from './IncidentCard';
import { IncidentPageControls, type IncidentPagination } from './IncidentPageControls';
import { IncidentStatusFilterBar } from './IncidentStatusFilterBar';
import { ServiceIncidentDialog } from './ServiceIncidentDialog';
import { UserSummaryCard } from './UserSummaryCard';

interface ServiceDashboardProps {
  navigation: NavigationProps;
  userDisplayName: string;
  serviceKey: string | null;
  incidents: ServiceIncident[];
  pagination: IncidentPagination;
  statistics: ServiceIncidentStatisticsItem[] | undefined;
  statusFilter: 'ALL' | IncidentStatusCode;
  onStatusFilterChange: (status: 'ALL' | IncidentStatusCode) => void;
}

export function ServiceDashboard({
  navigation,
  userDisplayName,
  serviceKey,
  incidents,
  pagination,
  statistics,
  statusFilter,
  onStatusFilterChange,
}: ServiceDashboardProps) {
  const { t } = useTranslation();
  const [selectedIncident, setSelectedIncident] = useState<ServiceIncident | null>(null);
  const closeIncident = () => setSelectedIncident(null);
  const isEmpty = incidents.length === 0 && !pagination.isPending && !pagination.isLoadingError;

  return (
    <AppShell navigation={navigation}>
      <main className="container mx-auto flex-1 px-4 pt-8 pb-6 lg:py-14">
        <div className="mx-auto max-w-4xl">
          <h1 className="mb-3 text-foreground">{t(($) => $.dashboard.serviceTitle)}</h1>
          <UserSummaryCard
            displayName={userDisplayName}
            serviceLabel={
              serviceKey === null
                ? t(($) => $.dashboard.unassigned)
                : getServiceLabel(serviceKey, getCurrentLocale())
            }
          />
          <section aria-labelledby="service-incidents-heading">
            <div className="mb-5 flex flex-col items-center gap-4 text-center">
              <h2 id="service-incidents-heading" className="text-foreground sm:whitespace-nowrap">
                {t(($) => $.dashboard.serviceIncidents)}
              </h2>
              <IncidentStatusFilterBar
                value={statusFilter}
                statistics={statistics}
                onChange={onStatusFilterChange}
              />
            </div>
            {isEmpty ? (
              <IncidentListMessage>
                <StreetSignFigure className="-mt-4 mb-2 max-w-72" />
                <p className="text-muted-foreground">{t(($) => $.dashboard.serviceEmpty)}</p>
              </IncidentListMessage>
            ) : incidents.length > 0 ? (
              <IncidentSheet className="mb-2 lg:mb-6">
                {incidents.map((incident) => (
                  <IncidentCard
                    key={incident.id}
                    incident={incident}
                    onClick={() => setSelectedIncident(incident)}
                  />
                ))}
              </IncidentSheet>
            ) : null}
            <IncidentPageControls pagination={pagination} />
          </section>
        </div>
      </main>
      {selectedIncident !== null && (
        <ServiceIncidentDialog
          key={selectedIncident.id}
          incident={selectedIncident}
          onClose={closeIncident}
        />
      )}
    </AppShell>
  );
}
