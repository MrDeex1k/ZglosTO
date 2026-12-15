import type { IncidentStatusCode } from '@zglosto/contracts';
import { motion } from 'motion/react';
import { useTranslation } from 'react-i18next';

import { cn } from '@/lib/utils';

import { getIncidentStatusLabel } from '../lib/incident-status';

const STAGES: readonly IncidentStatusCode[] = ['reported', 'in_progress', 'resolved'];

const STAGE_FILL_CLASS_NAMES: Record<IncidentStatusCode, string> = {
  reported: 'bg-brand-primary',
  in_progress: 'bg-warning',
  resolved: 'bg-success',
};

const STAGE_TEXT_CLASS_NAMES: Record<IncidentStatusCode, string> = {
  reported: 'text-brand-primary',
  in_progress: 'text-warning-foreground',
  resolved: 'text-success',
};

const FILL_TRANSITION = { duration: 0.6, ease: [0.25, 1, 0.5, 1] } as const;

function stageIndex(status: IncidentStatusCode): number {
  return STAGES.indexOf(status);
}

/**
 * Three-stop progress line for a report: reported, in repair, fixed. The filled part and the
 * current stop take the colour of the current stage, so the status reads without a badge.
 */
export function StatusTrack({
  status,
  className,
}: Readonly<{ status: IncidentStatusCode; className?: string }>) {
  const { t } = useTranslation();
  const current = stageIndex(status);

  return (
    <div className={cn('w-full', className)}>
      <p className="sr-only">
        {t(($) => $.incidents.track.label)}: {getIncidentStatusLabel(status)}
      </p>
      <div aria-hidden="true" className="relative mx-2 h-1 rounded-full bg-border">
        <motion.div
          className={cn(
            'absolute inset-y-0 left-0 origin-left rounded-full',
            STAGE_FILL_CLASS_NAMES[status],
          )}
          style={{ width: `${(current / (STAGES.length - 1)) * 100}%` }}
          initial={{ scaleX: 0 }}
          animate={{ scaleX: 1 }}
          transition={FILL_TRANSITION}
        />
        {STAGES.map((stage, index) => (
          <span
            key={stage}
            className={cn(
              'absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 transition-colors duration-500 motion-reduce:transition-none',
              index <= current
                ? cn('border-transparent', STAGE_FILL_CLASS_NAMES[status])
                : 'border-border bg-card',
              index === current && 'size-3.5 ring-4 ring-card',
            )}
            style={{ left: `${(index / (STAGES.length - 1)) * 100}%` }}
          />
        ))}
      </div>
      <ol aria-hidden="true" className="mt-3 grid grid-cols-3 text-xs">
        {STAGES.map((stage, index) => (
          <li
            key={stage}
            className={cn(
              index === 0 && 'text-left',
              index === 1 && 'text-center',
              index === 2 && 'text-right',
              index === current
                ? cn('font-bold', STAGE_TEXT_CLASS_NAMES[status])
                : index < current
                  ? 'text-foreground'
                  : 'text-muted-foreground',
            )}
          >
            {getIncidentStatusLabel(stage)}
          </li>
        ))}
      </ol>
    </div>
  );
}

/** Compact variant for list rows: three short segments and the current stage name. */
export function StatusTrackMini({ status }: Readonly<{ status: IncidentStatusCode }>) {
  useTranslation();
  const current = stageIndex(status);

  return (
    <span className="inline-flex items-center gap-2">
      <span aria-hidden="true" className="flex gap-0.5">
        {STAGES.map((stage, index) => (
          <span
            key={stage}
            className={cn(
              'h-1.5 w-4 rounded-full',
              index <= current ? STAGE_FILL_CLASS_NAMES[status] : 'bg-border',
            )}
          />
        ))}
      </span>
      <span className={cn('text-sm font-bold', STAGE_TEXT_CLASS_NAMES[status])}>
        {getIncidentStatusLabel(status)}
      </span>
    </span>
  );
}
