import { cn } from '@/lib/utils';

import { useTranslation } from 'react-i18next';

import {
  getServiceCategoryShortLabel,
  getServiceDotStyle,
  getServiceLabel,
} from '../config/services';
import { getCurrentLocale } from '../i18n';

/** Quiet service marker: a colour dot and the category name, with the unit's name beside it on request. */
export function ServiceTag({
  service,
  withFullName = false,
  className,
}: Readonly<{ service: string; withFullName?: boolean; className?: string }>) {
  useTranslation();
  const locale = getCurrentLocale();
  // Residents read the kind of problem ("Roads"), not the department's initials.
  const shortLabel = getServiceCategoryShortLabel(service, locale);
  const fullLabel = getServiceLabel(service, locale);

  return (
    <span
      className={cn(
        'inline-flex min-w-0 items-center gap-2 text-sm text-muted-foreground',
        className,
      )}
      title={withFullName ? undefined : fullLabel}
    >
      <span
        aria-hidden="true"
        className="size-2 shrink-0 rounded-full"
        style={getServiceDotStyle(service)}
      />
      <span className="font-medium text-foreground">{shortLabel}</span>
      {withFullName && shortLabel !== fullLabel && <span className="truncate">{fullLabel}</span>}
    </span>
  );
}
