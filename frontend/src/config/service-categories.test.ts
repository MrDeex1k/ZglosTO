import { createPublicWhiteLabelConfig, type CityService } from '@zglosto/contracts';
import { createI18n } from '@zglosto/i18n';
import { loadWhiteLabelConfigFile } from '@zglosto/white-label-config';
import { describe, expect, it } from 'vitest';

import {
  describeServiceCategoryFor,
  KNOWN_SERVICE_CATEGORIES,
  type ServiceCategoryContext,
} from './service-categories';
import { createWhiteLabelView } from './white-label-view';

const configDirectory = decodeURIComponent(
  new URL('../../../config/white-label/', import.meta.url).pathname,
);
const i18n = await createI18n('pl-PL');

function loadCity(fileName: string) {
  const config = createPublicWhiteLabelConfig(
    loadWhiteLabelConfigFile(`${configDirectory}${fileName}`).config,
  );
  const context: ServiceCategoryContext = {
    cityKey: config.city.key,
    fallbackServiceKey: config.routing.fallbackServiceKey,
    i18n,
  };
  const services = createWhiteLabelView(config).services;
  const service = (key: string): CityService => {
    const found = services.find((candidate) => candidate.key === key);
    if (found === undefined) throw new Error(`Missing service ${key} in ${fileName}`);
    return found;
  };
  return { config, context, services, service };
}

describe('service categories', () => {
  it('maps every ZgłosTO service explicitly by city and service key', () => {
    const city = loadCity('zglosto.yaml');
    expect(city.config.city.key).toBe('zglosto');
    expect(Object.keys(KNOWN_SERVICE_CATEGORIES.zglosto ?? {}).sort()).toEqual(
      city.services.map(({ key }) => key).sort(),
    );

    expect(
      describeServiceCategoryFor(city.service('public_transit'), 'pl-PL', city.context),
    ).toEqual({
      label: 'Komunikacja miejska',
      shortLabel: 'Komunikacja',
      example: 'Zniszczona wiata, usterka w pojeździe',
      unitName: 'Miejskie Przedsiębiorstwo Komunikacyjne',
    });
    expect(describeServiceCategoryFor(city.service('roads'), 'en', city.context)).toMatchObject({
      label: 'Roads and pavements',
      shortLabel: 'Roads',
    });
    expect(describeServiceCategoryFor(city.service('other'), 'pl-PL', city.context)).toEqual({
      label: 'Inne / nie wiem',
      shortLabel: 'Inne',
      example: 'Przekażemy sprawę do weryfikacji',
      unitName: null,
    });
  });

  it('keeps Gdańsk trams scoped to trams instead of all public transport', () => {
    const city = loadCity('test-gdansk.yaml');
    const trams = city.service('tram_operations');
    expect(trams.iconKey).toBe('bus');

    expect(describeServiceCategoryFor(trams, 'pl-PL', city.context)).toEqual({
      label: 'Obsługa tramwajów',
      shortLabel: 'Tramwaje',
      example: '',
      unitName: null,
    });
    expect(describeServiceCategoryFor(trams, 'en', city.context).shortLabel).toBe('Trams');
    expect(describeServiceCategoryFor(city.service('gdansk_triage'), 'en', city.context)).toEqual({
      label: 'Report Triage Team',
      shortLabel: 'Triage',
      example: 'We will pass it on for review',
      unitName: null,
    });
  });

  it('uses the configured copy of another city, including its description', () => {
    const city = loadCity('test-wroclaw.yaml');
    expect(
      describeServiceCategoryFor(city.service('street_lighting'), 'en', city.context),
    ).toMatchObject({ label: 'Street Lighting', shortLabel: 'Lighting', unitName: null });

    const described: CityService = {
      ...city.service('street_lighting'),
      description: { 'pl-PL': 'Latarnie przy bulwarach', en: 'Lamps along the boulevards' },
    };
    expect(describeServiceCategoryFor(described, 'en', city.context).example).toBe(
      'Lamps along the boulevards',
    );
  });

  it('keeps services that share an icon distinct', () => {
    const city = loadCity('test-gdansk.yaml');
    const trams = city.service('tram_operations');
    const buses: CityService = {
      ...trams,
      key: 'bus_operations',
      label: { 'pl-PL': 'Obsługa autobusów', en: 'Bus Operations' },
      shortLabel: { 'pl-PL': 'Autobusy', en: 'Buses' },
    };

    const labels = [trams, buses].map(
      (service) => describeServiceCategoryFor(service, 'pl-PL', city.context).label,
    );
    expect(labels).toEqual(['Obsługa tramwajów', 'Obsługa autobusów']);
  });

  it('does not apply ZgłosTO copy to another city that reuses a ZgłosTO service key', () => {
    const gdansk = loadCity('test-gdansk.yaml');
    const warsaw = loadCity('zglosto.yaml');
    const borrowed: CityService = { ...warsaw.service('public_transit') };

    expect(describeServiceCategoryFor(borrowed, 'pl-PL', gdansk.context).label).toBe(
      'Miejskie Przedsiębiorstwo Komunikacyjne',
    );
    expect(describeServiceCategoryFor(borrowed, 'pl-PL', warsaw.context).label).toBe(
      'Komunikacja miejska',
    );
  });
});
