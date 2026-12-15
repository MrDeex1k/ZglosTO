import type { CityService, SupportedLocale } from '@zglosto/contracts';
import type { i18n as I18nInstance } from 'i18next';

export interface ServiceCategory {
  /** Resident-facing name of the kind of problem, e.g. "Roads and pavements". */
  label: string;
  /** Short form for list rows and tags, e.g. "Roads". */
  shortLabel: string;
  /** One example from the service's actual scope, or the review promise for the fallback. */
  example: string;
  /** The municipal unit behind the category; null when it would only repeat the label. */
  unitName: string | null;
}

/** Resident-facing categories with copy in the shared i18n catalog (`incidents.categories`). */
export type KnownServiceCategoryKey =
  | 'roads'
  | 'heating'
  | 'publicTransport'
  | 'waste'
  | 'sewers'
  | 'other';

/**
 * Category copy is written for the real scope of one city's services, so it is mapped explicitly
 * by city and service key. An icon says nothing about scope: Test Gdańsk uses the bus icon for
 * trams only, which must not read as "all public transport". Any city or service not listed here
 * keeps the labels and description from its own White-Label config.
 */
export const KNOWN_SERVICE_CATEGORIES: Readonly<
  Record<string, Readonly<Record<string, KnownServiceCategoryKey>>>
> = {
  zglosto: {
    district_heating: 'heating',
    public_transit: 'publicTransport',
    municipal_services: 'waste',
    sewer_emergency: 'sewers',
    roads: 'roads',
    other: 'other',
  },
};

export interface ServiceCategoryContext {
  cityKey: string;
  fallbackServiceKey: string;
  i18n: Pick<I18nInstance, 'getFixedT'>;
}

function findKnownServiceCategory(
  cityKey: string,
  serviceKey: string,
): KnownServiceCategoryKey | null {
  return KNOWN_SERVICE_CATEGORIES[cityKey]?.[serviceKey] ?? null;
}

/** Residents pick the kind of problem, not the department; the radio value stays the service key. */
export function describeServiceCategoryFor(
  service: CityService,
  locale: SupportedLocale,
  context: ServiceCategoryContext,
): ServiceCategory {
  const isFallback = service.key === context.fallbackServiceKey;
  const t = context.i18n.getFixedT(locale);
  const categoryKey = findKnownServiceCategory(context.cityKey, service.key);

  if (categoryKey === null) {
    const description = service.description?.[locale] ?? null;
    return {
      label: service.label[locale],
      shortLabel: service.shortLabel[locale],
      // The fallback has no fixed scope, so without a configured description it states the promise.
      example: description ?? (isFallback ? t(($) => $.incidents.categories.other.example) : ''),
      unitName: null,
    };
  }

  const unitName = isFallback ? null : service.label[locale];
  const label = t(($) => $.incidents.categories[categoryKey].label);
  return {
    label,
    shortLabel: t(($) => $.incidents.categories[categoryKey].short),
    example: t(($) => $.incidents.categories[categoryKey].example),
    unitName:
      unitName === null || unitName === label || unitName === service.shortLabel[locale]
        ? null
        : unitName,
  };
}
