import { findCityService, type CityService, type SupportedLocale } from '@zglosto/contracts';
import type { CSSProperties } from 'react';

import { i18n } from '../i18n';
import { describeServiceCategoryFor, type ServiceCategory } from './service-categories';
import { whiteLabelConfig, whiteLabelView } from './white-label';

export type { ServiceCategory } from './service-categories';

const serviceCatalog = whiteLabelView.services;

export const enabledServices = serviceCatalog.filter((service) => service.enabled);

export const assignableServices = enabledServices.filter(
  (service) => service.key !== whiteLabelConfig.routing.fallbackServiceKey,
);

function resolveService(value: string): CityService | null {
  return findCityService(serviceCatalog, value);
}

export function normalizeServiceKey(value: string): string {
  return resolveService(value)?.key ?? value;
}

export function isFallbackService(value: string): boolean {
  return normalizeServiceKey(value) === whiteLabelConfig.routing.fallbackServiceKey;
}

export function getFallbackServiceLabel(locale: SupportedLocale): string {
  return getServiceLabel(whiteLabelConfig.routing.fallbackServiceKey, locale);
}

export function getServiceLabel(value: string, locale: SupportedLocale): string {
  const service = resolveService(value);
  return service === null ? value : service.label[locale];
}

/** The service colour only marks a small dot, so it never competes with the status colours. */
export function getServiceDotStyle(value: string): CSSProperties {
  const color = resolveService(value)?.color;
  return { backgroundColor: color ?? 'var(--muted-foreground)' };
}

/**
 * Residents pick the kind of problem, not the department. Known ZgłosTO services use category copy
 * mapped by city and service key; every other city keeps its own configured labels and scope.
 */
export function describeServiceCategory(
  service: CityService,
  locale: SupportedLocale,
): ServiceCategory {
  return describeServiceCategoryFor(service, locale, {
    cityKey: whiteLabelConfig.city.key,
    fallbackServiceKey: whiteLabelConfig.routing.fallbackServiceKey,
    i18n,
  });
}

/** Resident-facing short category name for a stored service key, e.g. "Drogi" for "roads". */
export function getServiceCategoryShortLabel(value: string, locale: SupportedLocale): string {
  const service = resolveService(value);
  return service === null ? value : describeServiceCategory(service, locale).shortLabel;
}
