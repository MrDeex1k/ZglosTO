import type { CityService, CityServiceIconKey } from '@zglosto/contracts';
import {
  Bus,
  CircleHelp,
  Droplets,
  Flame,
  Lightbulb,
  ShieldAlert,
  TrafficCone,
  Trash2,
  Trees,
  type LucideIcon,
} from 'lucide-react';

import { useTranslation } from 'react-i18next';

import { describeServiceCategory, getServiceDotStyle } from '../../config/services';
import { getCurrentLocale } from '../../i18n';

const SERVICE_ICONS: Record<CityServiceIconKey, LucideIcon> = {
  bus: Bus,
  circle_help: CircleHelp,
  greenery: Trees,
  lighting: Lightbulb,
  road: TrafficCone,
  safety: ShieldAlert,
  trash: Trash2,
  utilities: Flame,
  water: Droplets,
};

interface ServicePickerProps {
  name: string;
  legend: string;
  services: readonly CityService[];
  value: string;
  errors: readonly unknown[];
  onChange: (serviceKey: string) => void;
  onBlur: () => void;
}

/**
 * Every kind of problem visible at once as a radio tile: one tap instead of opening a list. Tiles
 * speak the resident's language (what is broken) and name the unit only as a quiet footnote; the
 * radio value stays the city's service key. The colour dot is the same mark residents later see on
 * their report cards.
 */
export function ServicePicker({
  name,
  legend,
  services,
  value,
  errors,
  onChange,
  onBlur,
}: Readonly<ServicePickerProps>) {
  const { t } = useTranslation();
  const locale = getCurrentLocale();
  const isInvalid = errors.length > 0;

  return (
    <fieldset
      role="radiogroup"
      aria-required="true"
      aria-invalid={isInvalid}
      className="group/picker @container min-w-0"
      aria-describedby={isInvalid ? `${name}-errors` : undefined}
    >
      <legend className="mb-2 text-sm leading-none font-medium">
        {legend}{' '}
        <span aria-hidden="true" className="text-destructive">
          *
        </span>
      </legend>
      <div className="grid grid-cols-1 gap-2 @md:grid-cols-2">
        {services.map((service) => {
          const Icon = SERVICE_ICONS[service.iconKey];
          const category = describeServiceCategory(service, locale);
          const detailId = `${name}-${service.key}-detail`;
          return (
            <label
              key={service.key}
              className="group relative flex min-w-0 cursor-pointer gap-3 rounded-xl border border-border bg-background px-3 py-2 transition-[border-color,background-color,box-shadow,scale] duration-150 ease-out hover:border-foreground/25 active:scale-[0.98] has-checked:border-foreground has-checked:bg-card has-checked:shadow-sm has-focus-visible:ring-3 has-focus-visible:ring-ring/50 group-aria-invalid/picker:border-destructive/60 motion-reduce:transition-none motion-reduce:active:scale-100"
            >
              <Icon
                aria-hidden="true"
                strokeWidth={1.5}
                className="mt-0.5 size-5 shrink-0 text-muted-foreground transition-colors group-has-checked:text-foreground"
              />
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="flex min-w-0 items-center gap-2">
                  <span
                    aria-hidden="true"
                    className="size-2 shrink-0 rounded-full"
                    style={getServiceDotStyle(service.key)}
                  />
                  <span className="leading-snug font-medium text-foreground">{category.label}</span>
                </span>
                <span
                  id={detailId}
                  className="text-xs leading-snug text-pretty text-muted-foreground"
                >
                  {category.example}
                  {category.unitName === null ? null : (
                    <span className="mt-0.5 hidden text-muted-foreground group-has-checked:block @md:block">
                      {t(($) => $.incidents.reportForm.serviceUnit, { unit: category.unitName })}
                    </span>
                  )}
                </span>
              </span>
              <input
                type="radio"
                name={name}
                value={service.key}
                checked={value === service.key}
                required
                aria-describedby={detailId}
                onChange={() => onChange(service.key)}
                onBlur={onBlur}
                className="mt-0.5 size-4 shrink-0 cursor-pointer accent-foreground outline-none"
              />
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
