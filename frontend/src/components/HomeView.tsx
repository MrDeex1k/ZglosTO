import { Phone, Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { cn } from '@/lib/utils';

import { getCityIdentity } from '../config/white-label';
import { getCurrentLocale } from '../i18n';
import type { Incident } from '../types/incident';
import { AppShell, type NavigationProps } from './AppShell';
import { CityEmblem } from './CityEmblem';
import { StreetSignFigure } from './hairline/StreetSignFigure';
import { IncidentCard, IncidentListMessage, IncidentSheet } from './IncidentCard';
import { IncidentDetailsDialog } from './IncidentDetailsDialog';
import { ReportIncidentDialog } from './ReportIncidentDialog';
import { Button } from './ui/button';
import { DialogTrigger } from './ui/dialog';

interface HomeViewProps {
  selectedIncident: Incident | null;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  navigation: NavigationProps;
  isReportDialogOpen: boolean;
  onReportDialogOpenChange: (open: boolean) => void;
  reporterEmail: string | null;
  onOpenHistory: () => void;
  onSignIn: () => void;
  incidents: Incident[];
  visibleCount: number;
  isLoading: boolean;
  error: boolean;
  onRetry: () => void;
  onShowMore: () => void;
  onIncidentClick: (incident: Incident) => void;
}

const HOME_STEPS = [
  { key: 'reported', dotClassName: 'bg-brand-primary' },
  { key: 'inProgress', dotClassName: 'bg-warning' },
  { key: 'resolved', dotClassName: 'bg-success' },
] as const;

export function HomeView({
  navigation,
  isReportDialogOpen,
  onReportDialogOpenChange,
  reporterEmail,
  onOpenHistory,
  onSignIn,
  incidents,
  visibleCount,
  isLoading,
  error,
  onRetry,
  selectedIncident,
  isOpen,
  onOpenChange,
  onShowMore,
  onIncidentClick,
}: HomeViewProps) {
  const { t } = useTranslation();
  const cityName = getCityIdentity(getCurrentLocale()).displayName;

  return (
    <AppShell navigation={navigation}>
      <main className="container mx-auto flex-1 px-4 pt-10 pb-8 lg:pt-20 lg:pb-16">
        <div className="mx-auto grid max-w-6xl gap-12 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-16">
          <section aria-labelledby="home-heading" className="lg:sticky lg:top-10 lg:self-start">
            <p className="mb-5 flex items-center gap-2.5 font-display text-base font-bold text-foreground [font-stretch:112%]">
              <CityEmblem className="size-8 shrink-0" />
              {t(($) => $.navigation.city, { city: cityName })}
            </p>
            <h1 id="home-heading" className="max-w-[14ch] text-foreground">
              {t(($) => $.home.title)}
            </h1>
            <p className="mt-5 max-w-prose text-lg text-muted-foreground">
              {t(($) => $.home.description)}
            </p>
            <ReportIncidentDialog
              open={isReportDialogOpen}
              onOpenChange={onReportDialogOpenChange}
              reporterEmail={reporterEmail}
              onOpenHistory={onOpenHistory}
              onSignIn={onSignIn}
            >
              <DialogTrigger
                render={
                  <Button
                    size="xl"
                    className="mt-8 active:scale-[0.98] motion-reduce:active:scale-100"
                  />
                }
              >
                <Plus data-icon="inline-start" aria-hidden="true" />
                {t(($) => $.home.reportIncident)}
              </DialogTrigger>
            </ReportIncidentDialog>
            <p className="mt-5 flex items-center gap-2 text-sm text-muted-foreground">
              <Phone aria-hidden="true" className="size-4 shrink-0 text-destructive" />
              {t(($) => $.home.emergencyLine)}
            </p>
            <section
              aria-labelledby="home-steps-heading"
              className="mt-8 border-t border-border pt-5"
            >
              <h2 id="home-steps-heading" className="mb-4 text-xl text-foreground">
                {t(($) => $.home.stepsTitle)}
              </h2>
              <ol className="grid gap-4">
                {HOME_STEPS.map((step) => (
                  <li key={step.key} className="grid grid-cols-[auto_1fr] gap-x-3">
                    <span
                      aria-hidden="true"
                      className={cn('mt-1.5 size-2.5 rounded-full', step.dotClassName)}
                    />
                    <div>
                      <p className="font-bold text-foreground">
                        {t(($) => $.incidents.status[step.key])}
                      </p>
                      <p className="text-sm text-muted-foreground">
                        {t(($) => $.home.steps[step.key])}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            </section>
          </section>

          <section aria-labelledby="home-resolved-heading">
            <h2 id="home-resolved-heading" className="mb-5 text-foreground">
              {t(($) => $.home.recentlyResolved)}
            </h2>
            {isLoading ? (
              <IncidentListMessage>
                <output className="text-muted-foreground">{t(($) => $.home.loading)}</output>
              </IncidentListMessage>
            ) : error ? (
              <IncidentListMessage tone="error">
                <p role="alert" className="mb-4 text-destructive">
                  {t(($) => $.home.loadError)}
                </p>
                <Button variant="outline" size="lg" onClick={onRetry}>
                  {t(($) => $.home.retry)}
                </Button>
              </IncidentListMessage>
            ) : incidents.length === 0 ? (
              <IncidentListMessage>
                <StreetSignFigure className="-mt-4 mb-2 max-w-72" />
                <p className="text-muted-foreground">{t(($) => $.home.empty)}</p>
              </IncidentListMessage>
            ) : (
              <>
                <IncidentSheet className="mb-4">
                  {incidents.slice(0, visibleCount).map((incident, index) => (
                    <IncidentCard
                      key={incident.id}
                      incident={incident}
                      showStatus={false}
                      priority={index === 0}
                      onClick={() => onIncidentClick(incident)}
                    />
                  ))}
                </IncidentSheet>
                {visibleCount < incidents.length && visibleCount < 15 && (
                  <Button variant="ghost" size="lg" onClick={onShowMore}>
                    {t(($) => $.common.showMore)}
                  </Button>
                )}
              </>
            )}
          </section>
        </div>
      </main>
      <IncidentDetailsDialog
        incident={selectedIncident}
        open={isOpen}
        onOpenChange={onOpenChange}
      />
    </AppShell>
  );
}
