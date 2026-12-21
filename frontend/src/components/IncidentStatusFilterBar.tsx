import type { IncidentStatusCode, ServiceIncidentStatisticsItem } from '@zglosto/contracts';
import { LayoutGroup, motion } from 'motion/react';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import { cn } from '@/lib/utils';

import { getIncidentStatusLabel } from '../lib/incident-status';
import { incidentCount } from '../queries/incidents';

export type IncidentStatusFilter = 'ALL' | IncidentStatusCode;

const FILTERS: readonly IncidentStatusFilter[] = ['ALL', 'reported', 'in_progress', 'resolved'];

const DOT_CLASS_NAMES: Record<IncidentStatusFilter, string> = {
  ALL: 'bg-foreground',
  reported: 'bg-brand-primary',
  in_progress: 'bg-warning',
  resolved: 'bg-success',
};

/**
 * Segmented status filter. The active pill slides between segments; Motion honours the user's
 * reduced-motion preference through the MotionConfig set at the root.
 */
export function IncidentStatusFilterBar({
  value,
  statistics,
  onChange,
}: Readonly<{
  value: IncidentStatusFilter;
  statistics: readonly ServiceIncidentStatisticsItem[] | undefined;
  onChange: (filter: IncidentStatusFilter) => void;
}>) {
  const { t } = useTranslation();
  const groupId = useId();

  return (
    <LayoutGroup id={groupId}>
      <search className="shrink-0">
        <fieldset className="grid shrink-0 grid-cols-2 gap-1 rounded-xl bg-secondary p-1 sm:flex sm:w-fit sm:max-w-full sm:flex-nowrap">
          <legend className="sr-only">{t(($) => $.dashboard.filterLabel)}</legend>
          {FILTERS.map((filter) => {
            const count = incidentCount(statistics, filter === 'ALL' ? undefined : filter);
            const isActive = value === filter;
            return (
              <button
                key={filter}
                type="button"
                aria-pressed={isActive}
                onClick={() => onChange(filter)}
                className={cn(
                  'relative inline-flex h-9 shrink-0 pointer-coarse:h-11 cursor-pointer items-center gap-2 rounded-lg px-3 text-sm font-medium whitespace-nowrap transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
                  isActive ? 'text-foreground' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {isActive && (
                  <motion.span
                    layoutId="incident-status-filter-pill"
                    aria-hidden="true"
                    className="absolute inset-0 rounded-lg bg-card shadow-sm ring-1 ring-border"
                    transition={{ type: 'spring', bounce: 0.15, duration: 0.4 }}
                  />
                )}
                <span
                  aria-hidden="true"
                  className={cn('relative size-2 rounded-full', DOT_CLASS_NAMES[filter])}
                />
                <span className="relative">
                  {filter === 'ALL' ? t(($) => $.dashboard.all) : getIncidentStatusLabel(filter)}
                </span>
                {count === undefined ? null : (
                  <span className="relative text-muted-foreground tabular-nums">{count}</span>
                )}
              </button>
            );
          })}
        </fieldset>
      </search>
    </LayoutGroup>
  );
}
