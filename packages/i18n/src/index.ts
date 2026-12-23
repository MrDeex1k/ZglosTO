import {
  DEFAULT_LOCALE,
  DEPLOYMENT_TIMEZONE,
  SUPPORTED_LOCALES,
  type SupportedLocale,
} from '@zglosto/contracts';
import { createInstance, type i18n } from 'i18next';

import { resources, type TranslationCatalog } from './resources.js';

declare module 'i18next' {
  interface CustomTypeOptions {
    defaultNS: 'translation';
    enableSelector: true;
    resources: {
      translation: TranslationCatalog;
    };
  }
}

export { enTranslation, plPLTranslation, resources, type TranslationCatalog } from './resources.js';
export { DEFAULT_LOCALE, DEPLOYMENT_TIMEZONE, SUPPORTED_LOCALES, type SupportedLocale };

export function normalizeSupportedLocale(value: unknown): SupportedLocale | null {
  if (typeof value !== 'string') return null;
  const normalized = value.trim().replace('_', '-').toLowerCase();
  if (normalized === 'pl' || normalized.startsWith('pl-')) return 'pl-PL';
  if (normalized === 'en' || normalized.startsWith('en-')) return 'en';
  return null;
}

export function resolveSupportedLocale(
  candidates: readonly unknown[],
  fallback: SupportedLocale,
): SupportedLocale {
  for (const candidate of candidates) {
    const locale = normalizeSupportedLocale(candidate);
    if (locale !== null) return locale;
  }
  return fallback;
}

export async function createI18n(locale: SupportedLocale): Promise<i18n> {
  const instance = createInstance();
  await instance.init({
    lng: locale,
    fallbackLng: DEFAULT_LOCALE,
    supportedLngs: [...SUPPORTED_LOCALES],
    defaultNS: 'translation',
    resources,
    interpolation: { escapeValue: false },
    returnNull: false,
  });
  return instance;
}

const dateTimeFormatters = new Map<string, Intl.DateTimeFormat>();
const numberFormatters = new Map<SupportedLocale, Intl.NumberFormat>();

function getDateTimeFormatter(
  locale: SupportedLocale,
  timezone: typeof DEPLOYMENT_TIMEZONE,
): Intl.DateTimeFormat {
  const key = `${locale}:${timezone}`;
  let formatter = dateTimeFormatters.get(key);
  if (formatter === undefined) {
    formatter = new Intl.DateTimeFormat(locale, {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: timezone,
    });
    dateTimeFormatters.set(key, formatter);
  }
  return formatter;
}

// The API sends incident dates as `DD.MM.YYYY HH:mm` text in UTC.
const API_DATE_TIME = /^(\d{2})\.(\d{2})\.(\d{4}) (\d{2}):(\d{2})$/;
const wallClockFormatters = new Map<typeof DEPLOYMENT_TIMEZONE, Intl.DateTimeFormat>();

function getWallClockFormatter(timezone: typeof DEPLOYMENT_TIMEZONE): Intl.DateTimeFormat {
  let formatter = wallClockFormatters.get(timezone);
  if (formatter === undefined) {
    formatter = new Intl.DateTimeFormat('en-GB', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
      timeZone: timezone,
    });
    wallClockFormatters.set(timezone, formatter);
  }
  return formatter;
}

function formatApiDateTime(
  value: string,
  match: RegExpExecArray,
  timezone: typeof DEPLOYMENT_TIMEZONE,
): string {
  const [day, month, year, hour, minute] = match.slice(1);
  const date = new Date(`${year}-${month}-${day}T${hour}:${minute}:00Z`);
  // Some engines roll 30 February over to March instead of rejecting it.
  if (Number.isNaN(date.getTime()) || date.getUTCDate() !== Number(day)) return value;

  // The same order of digits in both languages: 12/23/2026 would be ambiguous.
  const parts = getWallClockFormatter(timezone).format(date).match(/\d+/g);
  if (parts?.length !== 5) return value;
  const [localDay, localMonth, localYear, localHour, localMinute] = parts;
  return `${localDay}.${localMonth}.${localYear} ${localHour}:${localMinute}`;
}

export function formatDateTime(
  dateValue: string,
  locale: SupportedLocale,
  timezone: typeof DEPLOYMENT_TIMEZONE,
): string {
  const apiMatch = API_DATE_TIME.exec(dateValue);
  if (apiMatch !== null) return formatApiDateTime(dateValue, apiMatch, timezone);

  const date = new Date(dateValue);
  if (Number.isNaN(date.getTime())) return dateValue;

  return getDateTimeFormatter(locale, timezone).format(date);
}

export function formatNumber(value: number, locale: SupportedLocale): string {
  let formatter = numberFormatters.get(locale);
  if (formatter === undefined) {
    formatter = new Intl.NumberFormat(locale);
    numberFormatters.set(locale, formatter);
  }
  return formatter.format(value);
}

export { incidentSubmissionNotice } from './incident-submission.js';
