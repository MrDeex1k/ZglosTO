import { describe, expect, test } from 'vitest';

import {
  createI18n,
  DEPLOYMENT_TIMEZONE,
  enTranslation,
  formatDateTime,
  normalizeSupportedLocale,
  plPLTranslation,
  resolveSupportedLocale,
} from './index.js';

function collectKeys(value: object, prefix = ''): string[] {
  return Object.entries(value).flatMap(([key, nestedValue]) => {
    const path = prefix.length === 0 ? key : `${prefix}.${key}`;
    return typeof nestedValue === 'string' ? [path] : collectKeys(nestedValue as object, path);
  });
}

function collectValues(value: object): string[] {
  return Object.values(value).flatMap((nestedValue) =>
    typeof nestedValue === 'string' ? [nestedValue] : collectValues(nestedValue as object),
  );
}

describe('locale contract', () => {
  test.each([
    ['pl', 'pl-PL'],
    ['pl_PL', 'pl-PL'],
    ['en-US', 'en'],
    ['en-GB', 'en'],
    ['de-DE', null],
  ])('normalizes %s to %s', (input, expected) => {
    expect(normalizeSupportedLocale(input)).toBe(expected);
  });

  test('uses the first supported preference and then the explicit fallback', () => {
    expect(resolveSupportedLocale(['de-DE', 'en-US'], 'pl-PL')).toBe('en');
    expect(resolveSupportedLocale(['de-DE'], 'pl-PL')).toBe('pl-PL');
  });

  test('keeps Polish and English catalog keys identical', () => {
    expect(collectKeys(enTranslation).sort()).toEqual(collectKeys(plPLTranslation).sort());
  });

  test('does not expose implementation phase labels in the mobile catalog', () => {
    expect(collectValues(plPLTranslation.mobile)).not.toContainEqual(
      expect.stringMatching(/^Faza \d/),
    );
    expect(collectValues(enTranslation.mobile)).not.toContainEqual(
      expect.stringMatching(/^Phase \d/),
    );
  });

  test('creates an isolated translated i18next instance', async () => {
    const instance = await createI18n('en');
    expect(instance.t(($) => $.incidents.status.reported)).toBe('Reported');
  });

  test('keeps the permanent 112 notice available in both supported languages', () => {
    expect(plPLTranslation.incidents.emergencyDisclaimer.message).toBe(
      'ZgłosTO nie służy do obsługi sytuacji alarmowych. Jeśli występuje bezpośrednie zagrożenie życia, zdrowia, mienia lub bezpieczeństwa, zadzwoń pod numer 112.',
    );
    expect(enTranslation.incidents.emergencyDisclaimer.message).toBe(
      'ZgłosTO is not intended for emergency response. If there is an immediate threat to life, health, property, or safety, call 112.',
    );
  });

  test('formats winter and summer timestamps in Europe/Warsaw', () => {
    expect(formatDateTime('2026-01-15T12:00:00Z', 'en', DEPLOYMENT_TIMEZONE)).toContain('13:00');
    expect(formatDateTime('2026-07-15T12:00:00Z', 'en', DEPLOYMENT_TIMEZONE)).toContain('14:00');
  });

  test.each([
    ['winter time', '23.12.2026 11:08', '23.12.2026 12:08'],
    ['summer time', '15.07.2026 11:08', '15.07.2026 13:08'],
    ['midnight', '23.12.2026 23:00', '24.12.2026 00:00'],
    ['the next day in summer', '15.07.2026 22:30', '16.07.2026 00:30'],
    ['the next year', '31.12.2026 23:30', '01.01.2027 00:30'],
    ['the last minute before the spring change', '29.03.2026 00:59', '29.03.2026 01:59'],
    ['the spring change', '29.03.2026 01:00', '29.03.2026 03:00'],
  ])('converts UTC text from the API to Europe/Warsaw: %s', (_name, utc, expected) => {
    expect(formatDateTime(utc, 'pl-PL', DEPLOYMENT_TIMEZONE)).toBe(expected);
    expect(formatDateTime(utc, 'en', DEPLOYMENT_TIMEZONE)).toBe(expected);
  });

  test.each(['', 'brak daty', '32.01.2026 10:00', '30.02.2026 10:00', '01.01.2026 24:00'])(
    'returns text that is not a valid date unchanged: %j',
    (value) => {
      expect(formatDateTime(value, 'pl-PL', DEPLOYMENT_TIMEZONE)).toBe(value);
    },
  );
});
