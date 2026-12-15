import { ChevronRight, MapPin } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { cn } from '@/lib/utils';

import type { Incident } from '../types/incident';
import { formatPolishDate } from '../utils/dateUtils';
import { ServiceTag } from './ServiceTag';
import { StatusTrackMini } from './StatusTrack';

interface IncidentCardProps {
  incident: Incident;
  onClick?: (incident: Incident) => void;
  /** Hide the status track where every row shares the same status, like the resolved feed. */
  showStatus?: boolean;
  /** The first row's photo is likely the largest paint on the page, so it loads eagerly. */
  priority?: boolean;
}

/** One sheet that holds incident rows separated by hairlines instead of a stack of cards. */
export function IncidentSheet({
  children,
  className,
}: Readonly<{ children: ReactNode; className?: string }>) {
  return (
    <ul
      className={cn(
        'divide-y divide-border overflow-hidden rounded-sheet border border-border bg-card',
        className,
      )}
    >
      {children}
    </ul>
  );
}

/** Quiet text block for loading, empty and error states, separated by a rule instead of a box. */
export function IncidentListMessage({
  children,
  tone = 'muted',
}: Readonly<{ children: ReactNode; tone?: 'muted' | 'error' }>) {
  return (
    <div
      className={cn('border-t py-10', tone === 'error' ? 'border-destructive/40' : 'border-border')}
    >
      {children}
    </div>
  );
}

/** A single incident row. Render it inside an IncidentSheet. */
export function IncidentCard({
  incident,
  onClick,
  showStatus = true,
  priority = false,
}: IncidentCardProps) {
  const { t } = useTranslation();
  const cardImageUrl =
    incident.adminStatus === 'resolved'
      ? (incident.resolvedImageUrl ?? incident.imageUrl)
      : incident.imageUrl;

  return (
    <li
      className={cn(
        'group/incident relative transition-colors duration-200 motion-reduce:transition-none',
        onClick ? 'hover:bg-muted/70' : undefined,
      )}
    >
      {onClick !== undefined && (
        <button
          type="button"
          aria-label={t(($) => $.incidents.management.openDetails, {
            description: incident.description,
          })}
          className="absolute inset-0 z-10 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset"
          onClick={() => onClick(incident)}
        />
      )}
      <div className="flex items-start gap-3 px-5 py-4 sm:gap-4 sm:px-6 sm:py-5">
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
            {showStatus && <StatusTrackMini status={incident.adminStatus} />}
            <ServiceTag service={incident.service} />
          </div>

          <p className="line-clamp-2 text-base font-bold text-foreground">{incident.description}</p>

          <div className="flex flex-col gap-1 text-sm text-muted-foreground sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-4">
            <span className="inline-flex min-w-0 items-start gap-1.5">
              <MapPin aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              <span className="truncate">{incident.address}</span>
            </span>
            <span>
              {incident.resolvedAt
                ? t(($) => $.incidents.resolvedAt, { date: formatPolishDate(incident.resolvedAt) })
                : t(($) => $.incidents.reportedAt, { date: formatPolishDate(incident.createdAt) })}
            </span>
          </div>
        </div>

        {cardImageUrl !== null && (
          <img
            src={cardImageUrl}
            alt={t(($) => $.incidents.imageAlt)}
            loading={priority ? 'eager' : 'lazy'}
            fetchPriority={priority ? 'high' : 'auto'}
            decoding="async"
            className="size-14 shrink-0 rounded-lg object-cover md:size-20"
          />
        )}
        {onClick !== undefined && (
          <ChevronRight
            aria-hidden="true"
            className="mt-1 size-5 shrink-0 self-center text-muted-foreground transition-transform duration-200 group-hover/incident:translate-x-0.5 group-hover/incident:text-foreground motion-reduce:transition-none motion-reduce:group-hover/incident:translate-x-0"
          />
        )}
      </div>
    </li>
  );
}
