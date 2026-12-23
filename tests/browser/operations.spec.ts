import { expect, test } from '@playwright/test';

function session(role: 'admin' | 'sluzby' | 'mieszkaniec', serviceKey: string | null = null) {
  return {
    session: { id: 'operations-session', userId: 'operations-user' },
    user: {
      id: 'operations-user',
      email: 'operations@example.test',
      name: 'Testowy Operator',
      emailVerified: true,
      uprawnienia: role,
      serviceKey,
    },
  };
}

test('a signed-out operator gets a sign-in form without public navigation', async ({ page }) => {
  await page.route('**/api/auth/get-session', (route) => route.fulfill({ json: null }));
  await page.goto('/operacje');
  await expect(page.getByRole('heading', { name: 'Zaloguj się' })).toBeVisible();
  await expect(page.getByRole('button', { name: /zarejestruj|zgłoś incydent/i })).toHaveCount(0);
});

for (const role of ['mieszkaniec', 'sluzby'] as const) {
  test(`does not load an operations queue with role ${role} and no active assignment`, async ({
    page,
  }) => {
    await page.route('**/api/auth/get-session', (route) => route.fulfill({ json: session(role) }));
    const incidentRequests: string[] = [];
    page.on('request', (request) => {
      if (request.url().includes('/incydenty')) incidentRequests.push(request.url());
    });
    await page.goto('/operacje');
    await expect(
      page.getByRole('heading', { name: 'Brak dostępu do panelu operacyjnego' }),
    ).toBeVisible();
    expect(incidentRequests).toEqual([]);
  });
}

test('shows the administrator panel for an administrator', async ({ page }) => {
  await page.route('**/api/auth/get-session', (route) => route.fulfill({ json: session('admin') }));
  await page.route('**/api/admin/statystyki', (route) => route.fulfill({ json: [] }));
  await page.goto('/operacje');
  await expect(page.getByRole('heading', { name: 'Panel administratora' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Uprawnienia służb' })).toBeVisible();
});

test('closes the service panel when the session loses its role', async ({ page }) => {
  let current = session('sluzby', 'roads');
  await page.clock.install();
  await page.route('**/api/auth/get-session', (route) => route.fulfill({ json: current }));
  await page.route(/\/api\/sluzby\/incydenty\?/, (route) =>
    route.fulfill({ json: { items: [], nextCursor: null } }),
  );
  await page.route('**/api/sluzby/statystyki', (route) => route.fulfill({ json: [] }));
  await page.goto('/operacje');
  await expect(page.getByRole('heading', { name: 'Panel służby' })).toBeVisible();
  current = session('mieszkaniec');
  await page.clock.fastForward(16_000);
  await expect(
    page.getByRole('heading', { name: 'Brak dostępu do panelu operacyjnego' }),
  ).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Panel służby' })).toHaveCount(0);
});

test('shows the administrator incident dialog in English', async ({ page }) => {
  await page.addInitScript(() => window.localStorage.setItem('zglosto.locale', 'en'));
  await page.route('**/api/auth/get-session', (route) => route.fulfill({ json: session('admin') }));
  await page.route('**/api/admin/statystyki', (route) => route.fulfill({ json: [] }));
  await page.route(/\/api\/admin\/incydenty\?/, (route) =>
    route.fulfill({
      json: {
        items: [
          {
            id_zgloszenia: '6f1c1b56-2a8e-4d0f-9d0e-5f4f3d1f0a11',
            revision: 1,
            opis_zgloszenia: 'Broken bench in the park',
            mail_zglaszajacego: 'resident@example.test',
            adres_zgloszenia: 'Skaryszewski Park',
            latitude: null,
            longitude: null,
            zdjecie_incydentu_zglaszanego: null,
            zdjecie_incydentu_rozwiazanego: null,
            sprawdzenie_incydentu: false,
            status_incydentu: 'reported',
            typ_sluzby: 'other',
            llm_odpowiedz: null,
            llm_classification: 'municipal',
            llm_model_available: true,
            llm_source: 'model',
            llm_reason: null,
            data_godzina_zgloszenia: '2026-11-24T12:00:00.000Z',
            data_godzina_rozwiazania: null,
          },
        ],
        nextCursor: null,
      },
    }),
  );
  await page.goto('/operacje');
  await page.getByRole('button', { name: /Broken bench in the park/ }).click();

  const dialog = page.getByRole('dialog', { name: 'Report details' });
  await expect(dialog).toContainText('Here are the details of the report.');
  await expect(dialog.getByRole('heading', { name: 'Information', exact: true })).toBeVisible();
  await expect(dialog.getByRole('heading', { name: 'Photos', exact: true })).toBeVisible();
  await expect(dialog.getByRole('heading', { name: 'Management', exact: true })).toBeVisible();
  await expect(dialog.getByRole('heading', { name: 'Report status', exact: true })).toBeVisible();
  await expect(dialog).toContainText('Reported on');
  await expect(dialog).toContainText('Reporter email');
  await expect(dialog).toContainText('No photos were added to this report');
  await expect(dialog).toContainText(
    'Attention! This report needs to be assigned to the right municipal service.',
  );
  await expect(
    dialog.getByRole('combobox', { name: 'Assign the report to a service' }),
  ).toBeVisible();
  await expect(dialog.getByRole('group', { name: 'Verified?' })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'NO' })).toHaveAttribute('aria-pressed', 'true');
  await expect(dialog.getByRole('button', { name: 'Save assignment' })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Save status' })).toBeVisible();
  await expect(dialog).not.toContainText(/Zapisz|Zgłoszenia|Informacje|Wybierz/);
});
