import { expect, test } from '@playwright/test';
import type {
  CurrentDatabaseIncidentDto,
  CurrentIncidentListItemDto,
  ServiceIncidentListItemDto,
} from '../../packages/contracts/src/incidents.ts';

const session = '**/api/auth/get-session';

for (const role of ['admin', 'mieszkaniec', 'sluzby'] as const) {
  test(`redirects a visitor from the ${role} dashboard to login`, async ({ page }) => {
    await page.route(session, (route) => route.fulfill({ json: null }));
    await page.goto(`/dashboard/${role}`);
    await expect(page).toHaveURL(
      (url) =>
        url.pathname === '/login' && url.searchParams.get('redirect') === `/dashboard/${role}`,
    );
    await expect(page.getByRole('heading', { name: 'Zaloguj się' })).toBeVisible();
  });
}

test('redirects a resident from the service dashboard to their own dashboard', async ({ page }) => {
  await page.route(session, (route) =>
    route.fulfill({
      json: {
        session: { id: 'test-session', userId: 'test-resident' },
        user: {
          id: 'test-resident',
          email: 'resident@example.test',
          name: 'Testowy Mieszkaniec',
          emailVerified: true,
          uprawnienia: 'mieszkaniec',
          serviceKey: null,
        },
      },
    }),
  );
  await page.route(/\/api\/mieszkaniec\/incydenty\?/, (route) =>
    route.fulfill({ json: { items: [], nextCursor: null } }),
  );
  await page.goto('/dashboard/sluzby');
  await expect(page).toHaveURL('/dashboard/mieszkaniec');
  await expect(page.getByRole('heading', { name: 'Panel Mieszkańca' })).toBeVisible();
});

const residentSession = {
  session: { id: 'test-session', userId: 'test-resident' },
  user: {
    id: 'test-resident',
    email: 'resident@example.test',
    name: 'Testowy Mieszkaniec',
    emailVerified: true,
    uprawnienia: 'mieszkaniec',
    serviceKey: null,
  },
};

const residentIncident: CurrentIncidentListItemDto = {
  id_zgloszenia: 'f0c4b1f2-3a51-4a8e-9a83-6f2f0e7d1c11',
  opis_zgloszenia: 'Zapadnięty chodnik',
  mail_zglaszajacego: 'resident@example.test',
  adres_zgloszenia: 'Rynek 1',
  latitude: null,
  longitude: null,
  zdjecie_incydentu_zglaszanego: null,
  zdjecie_incydentu_rozwiazanego: null,
  sprawdzenie_incydentu: false,
  status_incydentu: 'reported',
  typ_sluzby: 'roads',
  llm_odpowiedz: null,
  llm_classification: 'municipal',
  llm_model_available: true,
  llm_source: 'model',
  llm_reason: null,
  data_godzina_zgloszenia: '20.11.2026 10:00',
  data_godzina_rozwiazania: null,
};

for (const [label, items, button] of [
  ['without reports', [], 'Zgłoś pierwszy problem'],
  ['with reports', [residentIncident], 'Zgłoś problem'],
] as const) {
  test(`opens the report form straight from the resident dashboard ${label}`, async ({ page }) => {
    await page.route(session, (route) => route.fulfill({ json: residentSession }));
    await page.route(/\/api\/mieszkaniec\/incydenty\?/, (route) =>
      route.fulfill({ json: { items, nextCursor: null } }),
    );
    await page.goto('/dashboard/mieszkaniec');
    await page.getByRole('button', { name: button, exact: true }).click();
    const form = page.getByRole('dialog', { name: 'Nowe zgłoszenie' });
    await expect(form).toBeVisible();
    await expect(page).toHaveURL('/dashboard/mieszkaniec');
    await expect(form.getByLabel(/^Twój adres e-mail/)).toHaveValue('resident@example.test');
    await expect(form.getByLabel(/^Twój adres e-mail/)).toHaveAccessibleDescription(
      'Zgłoszenie pojawi się w Twoim panelu.',
    );
  });
}

test('labels resident report rows with the category and an open arrow', async ({ page }) => {
  await page.route(session, (route) => route.fulfill({ json: residentSession }));
  await page.route(/\/api\/mieszkaniec\/incydenty\?/, (route) =>
    route.fulfill({ json: { items: [residentIncident], nextCursor: null } }),
  );
  await page.goto('/dashboard/mieszkaniec');
  const row = page.getByRole('listitem').filter({ hasText: residentIncident.opis_zgloszenia });
  await expect(row).toContainText('Drogi');
  await expect(row.locator('svg.lucide-chevron-right')).toBeVisible();
});

test('keeps service edits open and retries against the refreshed incident revision', async ({
  page,
}) => {
  const incidentFields = {
    id_zgloszenia: 'cb453cdd-8389-42da-8e49-b1281edd0aa4',
    opis_zgloszenia: 'Uszkodzona nawierzchnia',
    adres_zgloszenia: 'Rynek 1',
    mail_zglaszajacego: 'resident@example.test',
    latitude: null,
    longitude: null,
    typ_sluzby: 'roads',
    zdjecie_incydentu_zglaszanego: null,
    zdjecie_incydentu_rozwiazanego: null,
    llm_odpowiedz: null,
    llm_classification: 'municipal',
    llm_model_available: true,
    llm_source: 'model',
    llm_reason: null,
  } as const;
  const photo = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGNgAAAAAgABSK+kcQAAAABJRU5ErkJggg==',
    'base64',
  );
  const storedResolution = {
    id: 'stored-resolution',
    kind: 'resolution',
    status: 'pending',
    original: {
      objectKey: 'stored.png',
      mimeType: 'image/png',
      sizeBytes: photo.length,
      checksumSha256: 'fixture',
    },
    processed: null,
    width: null,
    height: null,
    failureCode: null,
    url: '/test-resolution.png',
  } as const;
  const incident: ServiceIncidentListItemDto = {
    ...incidentFields,
    revision: 7,
    status_incydentu: 'reported',
    sprawdzenie_incydentu: false,
    data_godzina_zgloszenia: '20.11.2026 10:00',
    data_godzina_rozwiazania: null,
  };
  const saved: CurrentDatabaseIncidentDto = {
    ...incidentFields,
    status_incydentu: 'in_progress',
    sprawdzenie_incydentu: true,
    reporter_user_id: null,
    zdjecie_incydentu_rozwiazanego: storedResolution,
    data_zgloszenia: '2026-11-20',
    godzina_zgloszenia: '10:00:00',
    data_rozwiazania: null,
    godzina_rozwiazania: null,
  };

  await page.route(session, (route) =>
    route.fulfill({
      json: {
        session: { id: 'test-session', userId: 'test-service' },
        user: {
          id: 'test-service',
          email: 'service@example.test',
          name: 'Testowa Służba',
          emailVerified: true,
          uprawnienia: 'sluzby',
          serviceKey: 'roads',
        },
      },
    }),
  );

  await page.route('**/test-resolution.png', (route) =>
    route.fulfill({ body: photo, contentType: 'image/png' }),
  );

  let currentIncident = incident;
  let canRefresh = true;
  const writes: Array<{ revision: string | null; body: unknown }> = [];
  const olderIncident = {
    ...incident,
    id_zgloszenia: 'cb453cdd-8389-42da-8e49-b1281edd0aa5',
    opis_zgloszenia: 'Starsze zgłoszenie',
  };
  await page.route(/\/api\/sluzby\/incydenty\?/, (route) => {
    const cursor = new URL(route.request().url()).searchParams.get('cursor');
    return route.fulfill({
      json:
        cursor === 'next'
          ? { items: [olderIncident], nextCursor: null }
          : { items: [currentIncident], nextCursor: 'next' },
    });
  });
  await page.route('**/api/sluzby/statystyki', (route) => route.fulfill({ json: [] }));
  await page.route(`**/api/sluzby/incydenty/${incident.id_zgloszenia}`, (route) =>
    canRefresh
      ? route.fulfill({ json: currentIncident })
      : route.fulfill({ status: 503, json: { error: 'Unavailable' } }),
  );
  await page.route('**/api/sluzby/incydenty/*/sprawdzenie', async (route) => {
    writes.push({
      revision: route.request().headers()['if-match'] ?? null,
      body: route.request().postDataJSON(),
    });
    if (writes.length === 1) {
      currentIncident = {
        ...incident,
        status_incydentu: 'in_progress',
        zdjecie_incydentu_rozwiazanego: storedResolution,
        revision: 8,
      };
      canRefresh = false;
      await route.fulfill({ status: 409, json: { error: 'Conflict' } });
      return;
    }
    currentIncident = { ...currentIncident, sprawdzenie_incydentu: true, revision: 9 };
    await route.fulfill({ json: { success: true, incydent: saved, revision: 9 } });
  });

  await page.goto('/dashboard/sluzby');
  const olderCard = page.getByRole('button', {
    name: 'Otwórz szczegóły zgłoszenia Starsze zgłoszenie',
  });
  await expect(olderCard).toHaveCount(0);
  await page.getByRole('button', { name: 'Pokaż więcej', exact: true }).click();
  await expect(olderCard).toBeVisible();
  await page
    .getByRole('button', { name: 'Otwórz szczegóły zgłoszenia Uszkodzona nawierzchnia' })
    .click();

  const dialog = page.getByRole('dialog');
  const save = dialog.getByRole('button', { name: 'Zapisz zmiany' });
  const reload = dialog.getByRole('button', { name: 'Pobierz aktualne dane' });
  await dialog.getByRole('button', { name: 'TAK', exact: true }).click();
  await save.click();
  await expect(dialog.getByRole('alert')).toContainText('Zgłoszenie zmieniło się w trakcie edycji');
  await expect(save).toBeDisabled();
  await reload.click();
  await expect(dialog.getByText('Nie udało się pobrać aktualnej listy zgłoszeń.')).toBeVisible();
  await expect(save).toBeDisabled();

  await dialog.locator('input[type="file"]').setInputFiles({
    name: 'draft.png',
    mimeType: 'image/png',
    buffer: photo,
  });
  canRefresh = true;
  await reload.click();
  await expect(dialog.getByRole('status')).toContainText('Stan w systemie');
  await expect(dialog.getByRole('combobox', { name: 'Status' })).toContainText('W naprawie');
  const savedPhoto = dialog.getByRole('img', { name: 'Zdjęcie miejsca po naprawie' });
  const draftPhoto = dialog.getByRole('img', { name: 'Podgląd zdjęcia po naprawie: draft.png' });
  await expect(savedPhoto).toBeVisible();
  await expect(draftPhoto).toBeVisible();
  await dialog.getByRole('button', { name: 'Usuń wybrane zdjęcie' }).click();
  await expect(draftPhoto).not.toBeVisible();
  await expect(savedPhoto).toBeVisible();
  await save.click();
  await expect(dialog).not.toBeVisible();
  expect(writes).toEqual([
    { revision: '"incident-7"', body: { sprawdzenie_incydentu: true } },
    { revision: '"incident-8"', body: { sprawdzenie_incydentu: true } },
  ]);
});

test('saves the admin status and flag together and stops on a conflicting revision', async ({
  page,
}) => {
  const incident: ServiceIncidentListItemDto = {
    ...residentIncident,
    opis_zgloszenia: 'Uszkodzona barierka',
    revision: 7,
  };
  let currentIncident = incident;
  const writes: unknown[] = [];

  await page.route(session, (route) =>
    route.fulfill({
      json: {
        session: { id: 'test-session', userId: 'test-admin' },
        user: {
          id: 'test-admin',
          email: 'admin@example.test',
          name: 'Testowy Administrator',
          emailVerified: true,
          uprawnienia: 'admin',
          serviceKey: null,
        },
      },
    }),
  );
  await page.route('**/api/admin/statystyki', (route) => route.fulfill({ json: [] }));
  await page.route(/\/api\/admin\/incydenty\?/, (route) =>
    route.fulfill({ json: { items: [currentIncident], nextCursor: null } }),
  );
  await page.route(`**/api/admin/incydenty/${incident.id_zgloszenia}/status`, async (route) => {
    writes.push(route.request().postDataJSON());
    if (writes.length === 1) {
      currentIncident = { ...incident, status_incydentu: 'in_progress', revision: 8 };
      await route.fulfill({ status: 409, json: { error: 'Incident has changed' } });
      return;
    }
    await route.fulfill({ json: { success: true } });
  });

  await page.goto('/dashboard/admin');
  const card = page.getByRole('button', {
    name: 'Otwórz szczegóły zgłoszenia Uszkodzona barierka',
  });
  const dialog = page.getByRole('dialog');
  const save = dialog.getByRole('button', { name: 'Zapisz status' });
  const status = dialog.getByRole('combobox', { name: 'Status' });
  const verified = dialog.getByRole('button', { name: 'TAK', exact: true });

  await card.click();
  await verified.click();
  await status.click();
  await page.getByRole('option', { name: 'Naprawione' }).click();
  await save.click();
  await expect(dialog.getByRole('alert')).toContainText(
    'Zamknij okno i otwórz zgłoszenie ponownie',
  );
  await expect(save).toBeDisabled();
  await dialog.getByRole('button', { name: 'NIE', exact: true }).click();
  await expect(save).toBeDisabled();

  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  await expect(page.getByRole('main')).toContainText('W naprawie');
  await card.click();
  await expect(status).toContainText('W naprawie');
  await verified.click();
  await save.click();
  await expect(dialog).not.toBeVisible();
  expect(writes).toEqual([
    { status_incydentu: 'resolved', sprawdzenie_incydentu: true, expectedRevision: 7 },
    { status_incydentu: 'in_progress', sprawdzenie_incydentu: true, expectedRevision: 8 },
  ]);
});
