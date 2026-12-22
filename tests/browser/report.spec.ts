import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { expect, test, type Locator, type Page } from '@playwright/test';
import type { CurrentCreateIncidentResponse } from '../../packages/contracts/src/incidents.ts';

const reportPath = '/api/mieszkaniec/incydenty';
const description = 'Uszkodzona nawierzchnia';
const email = 'resident@example.test';
const address = 'Rynek 1';
const uploadId = '16d378dd-b0a0-4011-b30a-4d6d0b247e8d';
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGNgAAAAAgABSK+kcQAAAABJRU5ErkJggg==',
  'base64',
);

function response(classification: 'municipal' | 'emergency'): CurrentCreateIncidentResponse {
  return {
    success: true,
    classification: {
      classification,
      serviceKey: 'roads',
      modelAvailable: true,
      source: 'model',
      reason: null,
    },
    incydent: {
      id_zgloszenia: '3a919acc-decf-4cf3-ad84-fa4269096f59',
      data_zgloszenia: '2026-11-24',
      godzina_zgloszenia: '12:00',
      opis_zgloszenia: description,
      mail_zglaszajacego: email,
      reporter_user_id: null,
      adres_zgloszenia: address,
      latitude: null,
      longitude: null,
      zdjecie_incydentu_zglaszanego: null,
      zdjecie_incydentu_rozwiazanego: null,
      sprawdzenie_incydentu: false,
      status_incydentu: 'reported',
      typ_sluzby: 'roads',
      llm_odpowiedz: null,
      llm_classification: classification,
      llm_model_available: true,
      llm_source: 'model',
      llm_reason: null,
      data_rozwiazania: null,
      godzina_rozwiazania: null,
    },
  };
}

async function openEmptyReportForm(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Zgłoś problem' }).click();
  return page.getByRole('dialog', { name: 'Nowe zgłoszenie' });
}

async function openReportForm(page: Page) {
  const form = await openEmptyReportForm(page);
  await form.getByRole('radio', { name: /Drogi i chodniki/ }).check();
  await form.getByLabel(/^Adres lub miejsce/).fill(address);
  await form.getByLabel(/^Co się stało/).fill(description);
  await form.getByLabel(/^Twój adres e-mail/).fill(email);
  return form;
}

const attachPhoto = (form: Locator) =>
  form.locator('input[type="file"]').setInputFiles({
    name: 'report.png',
    mimeType: 'image/png',
    buffer: png,
  });

test.beforeEach(async ({ page }) => {
  await page.route('**/api/auth/get-session', (route) => route.fulfill({ json: null }));
  await page.route(`**${reportPath}/glowna`, (route) => route.fulfill({ json: [] }));
});

test('submits a report without a photo', async ({ page }) => {
  await page.route(`**${reportPath}`, (route) =>
    route.fulfill({ status: 201, json: response('municipal') }),
  );
  const form = await openReportForm(page);
  const request = page.waitForRequest(
    (item) => item.method() === 'POST' && item.url().endsWith(reportPath),
  );
  await form.getByRole('button', { name: 'Wyślij zgłoszenie' }).click();

  expect((await request).postDataJSON()).toMatchObject({
    adres_zgloszenia: address,
    opis_zgloszenia: description,
    mail_zglaszajacego: email,
    typ_sluzby: 'roads',
    zdjecie_incydentu_zglaszanego_upload_id: null,
  });
  const confirmation = page.getByRole('alertdialog');
  await expect(confirmation).toContainText('Zgłoszenie przyjęte');
  await expect(confirmation).toContainText(address);
  await expect(confirmation).toContainText('Zarząd Dróg');
  await expect(confirmation).toContainText(email);
  await expect(
    confirmation.getByRole('button', { name: 'Zaloguj się lub załóż konto' }),
  ).toBeVisible();
  await confirmation.getByRole('button', { name: 'Gotowe' }).click();
  // The form was sent, so closing it must not ask to discard anything.
  await expect(form).not.toBeVisible();
  await expect(page.getByRole('alertdialog')).not.toBeVisible();
});

test('keeps a report started before the session loads and fills in the account address', async ({
  page,
}) => {
  const accountEmail = 'account@example.test';
  let releaseSession = () => {};
  const sessionReleased = new Promise<void>((resolve) => {
    releaseSession = resolve;
  });
  await page.route('**/api/auth/get-session', async (route) => {
    await sessionReleased;
    await route.fulfill({
      json: {
        session: { id: 'session-1', userId: 'user-1', expiresAt: '2030-01-01T00:00:00.000Z' },
        user: {
          id: 'user-1',
          email: accountEmail,
          emailVerified: true,
          name: 'Resident',
          uprawnienia: 'mieszkaniec',
          serviceKey: null,
        },
      },
    });
  });
  const form = await openEmptyReportForm(page);
  await form.getByLabel(/^Adres lub miejsce/).fill(address);
  await form.getByLabel(/^Co się stało/).fill(description);

  releaseSession();

  await expect(form.getByLabel(/^Twój adres e-mail/)).toHaveValue(accountEmail);
  await expect(form.getByLabel(/^Twój adres e-mail/)).not.toBeEditable();
  await expect(form.getByLabel(/^Adres lub miejsce/)).toHaveValue(address);
  await expect(form.getByLabel(/^Co się stało/)).toHaveValue(description);
});

test('sends a guest to sign in from the confirmation', async ({ page }) => {
  await page.route(`**${reportPath}`, (route) =>
    route.fulfill({ status: 201, json: response('municipal') }),
  );
  const form = await openReportForm(page);
  await form.getByRole('button', { name: 'Wyślij zgłoszenie' }).click();
  await page
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Zaloguj się lub załóż konto' })
    .click();
  await expect(page).toHaveURL(/\/login$/);
});

test('asks before discarding a draft and keeps it, photo included, when the resident goes back', async ({
  page,
}) => {
  const form = await openReportForm(page);
  await attachPhoto(form);
  await expect(form.getByRole('img', { name: 'Podgląd wybranego zdjęcia' })).toBeVisible();

  await page.keyboard.press('Escape');
  const discard = page.getByRole('alertdialog', { name: 'Odrzucić zgłoszenie?' });
  await expect(discard).toBeVisible();
  await discard.getByRole('button', { name: 'Wróć do formularza' }).click();
  await expect(discard).not.toBeVisible();
  await expect(form.getByLabel(/^Adres lub miejsce/)).toHaveValue(address);
  await expect(form.getByLabel(/^Co się stało/)).toHaveValue(description);
  await expect(form.getByRole('radio', { name: /Drogi i chodniki/ })).toBeChecked();
  await expect(form.getByRole('img', { name: 'Podgląd wybranego zdjęcia' })).toBeVisible();

  await form.getByRole('button', { name: 'Zamknij' }).click();
  await discard.getByRole('button', { name: 'Odrzuć', exact: true }).click();
  await expect(form).not.toBeVisible();

  await page.getByRole('button', { name: 'Zgłoś problem' }).click();
  await expect(form.getByLabel(/^Adres lub miejsce/)).toHaveValue('');
  await expect(form.getByRole('img', { name: 'Podgląd wybranego zdjęcia' })).toHaveCount(0);
});

test('asks before Back leaves a draft, keeps it with the photo, and leaves after discarding', async ({
  page,
}) => {
  await page.goto('/login');
  await page.getByRole('button', { name: 'Strona główna' }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.getByRole('button', { name: 'Zgłoś problem' }).click();
  const form = page.getByRole('dialog', { name: 'Nowe zgłoszenie' });
  await form.getByRole('radio', { name: /Drogi i chodniki/ }).check();
  await form.getByLabel(/^Adres lub miejsce/).fill(address);
  await form.getByLabel(/^Co się stało/).fill(description);
  await attachPhoto(form);
  await expect(form.getByRole('img', { name: 'Podgląd wybranego zdjęcia' })).toBeVisible();

  await page.goBack();
  const discard = page.getByRole('alertdialog', { name: 'Odrzucić zgłoszenie?' });
  await expect(discard).toBeVisible();
  await discard.getByRole('button', { name: 'Wróć do formularza' }).click();
  await expect(discard).not.toBeVisible();
  await expect(page).toHaveURL(/\/$/);
  await expect(form.getByLabel(/^Adres lub miejsce/)).toHaveValue(address);
  await expect(form.getByLabel(/^Co się stało/)).toHaveValue(description);
  await expect(form.getByRole('radio', { name: /Drogi i chodniki/ })).toBeChecked();
  await expect(form.getByRole('img', { name: 'Podgląd wybranego zdjęcia' })).toBeVisible();

  await page.goBack();
  await discard.getByRole('button', { name: 'Odrzuć', exact: true }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(form).toHaveCount(0);
});

test('locks the form while the report is sending and keeps an editable draft after a failure', async ({
  page,
}) => {
  await page.goto('/login');
  await page.getByRole('button', { name: 'Strona główna' }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.getByRole('button', { name: 'Zgłoś problem' }).click();
  const form = page.getByRole('dialog', { name: 'Nowe zgłoszenie' });
  await form.getByRole('radio', { name: /Drogi i chodniki/ }).check();
  await form.getByLabel(/^Adres lub miejsce/).fill(address);
  await form.getByLabel(/^Co się stało/).fill(description);
  await form.getByLabel(/^Twój adres e-mail/).fill(email);

  const { promise: answered, resolve: respond } = Promise.withResolvers<void>();
  let posts = 0;
  await page.route(`**${reportPath}`, async (route) => {
    posts += 1;
    await answered;
    await route.fulfill({ status: 503, json: { error: 'Unavailable' } });
  });
  // Release the held route even when an assertion fails, so the handler never dangles.
  try {
    const request = page.waitForRequest(
      (item) => item.method() === 'POST' && item.url().endsWith(reportPath),
    );
    await form.getByRole('button', { name: 'Wyślij zgłoszenie' }).click();
    await request;

    await expect(form.getByRole('button', { name: /Wysyłanie/ })).toBeDisabled();
    await expect(form.getByLabel(/^Adres lub miejsce/)).toBeDisabled();
    await expect(form.getByLabel(/^Co się stało/)).toBeDisabled();
    await expect(form.getByRole('radio', { name: /Drogi i chodniki/ })).toBeDisabled();
    await expect(form.getByRole('button', { name: 'Zamknij' })).toBeDisabled();

    await page.keyboard.press('Escape');
    await page.goBack();
    await expect(page).toHaveURL(/\/$/);
    await expect(form).toBeVisible();
    await expect(page.getByRole('alertdialog', { name: 'Odrzucić zgłoszenie?' })).toHaveCount(0);
  } finally {
    respond();
  }
  const failure = page.getByRole('alertdialog');
  await expect(failure).toContainText('Błąd wysyłania');
  await failure.getByRole('button', { name: 'Wróć do formularza' }).click();
  expect(posts).toBe(1);

  const addressField = form.getByLabel(/^Adres lub miejsce/);
  await expect(addressField).toBeEnabled();
  await expect(addressField).toHaveValue(address);
  await addressField.fill(`${address}, przy przystanku`);
  await expect(addressField).toHaveValue(`${address}, przy przystanku`);
  await expect(form.getByLabel(/^Co się stało/)).toHaveValue(description);
});

test('closes an untouched form without asking', async ({ page }) => {
  const form = await openEmptyReportForm(page);
  await form.getByRole('button', { name: 'Zamknij' }).click();
  await expect(form).not.toBeVisible();
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
});

test('uses resident-facing categories, a compact 112 notice and an optional photo', async ({
  page,
}) => {
  const form = await openEmptyReportForm(page);
  const categories = form.getByRole('radiogroup', { name: /Czego dotyczy problem/ });
  await expect(categories.getByRole('radio', { name: /Drogi i chodniki/ })).toBeVisible();
  await expect(categories.getByRole('radio', { name: /Inne \/ nie wiem/ })).toBeVisible();
  await expect(categories).toContainText('Obsługuje: Zarząd Dróg');
  await expect(form).toContainText('Ten formularz nie wzywa pomocy w nagłych sytuacjach.');
  await expect(form.getByLabel(/^Adres lub miejsce/)).toHaveAccessibleDescription(
    /Numer budynku nie jest wymagany/,
  );
  await expect(form.getByLabel(/^Co się stało/)).toHaveAccessibleDescription(
    /Nie wpisuj w opisie imienia, telefonu ani e-maila/,
  );
  await expect(form.getByLabel(/^Twój adres e-mail/)).toHaveAccessibleDescription(
    /Możesz zgłosić bez konta/,
  );
  await expect(form.getByText('Dodaj zdjęcie')).toBeVisible();
  await expect(form.getByRole('img')).toHaveCount(0);
});

test('opens the form full screen on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const form = await openEmptyReportForm(page);
  await expect(form).toBeVisible();
  // Poll past the open animation, which briefly scales the sheet.
  await expect
    .poll(async () => {
      const box = await form.boundingBox();
      return box && [box.x, box.y, box.width, box.height].map(Math.round);
    })
    .toEqual([0, 0, 390, 844]);
  await expect(form.getByRole('button', { name: 'Wyślij zgłoszenie' })).toBeInViewport();
});

test('shows the form in English, including the close button', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('combobox', { name: 'Język' }).selectOption('en');
  await page.getByRole('button', { name: 'Report a problem' }).click();
  const form = page.getByRole('dialog', { name: 'New report' });
  await expect(form.getByRole('radiogroup', { name: /What is the problem about/ })).toBeVisible();
  await expect(form.getByRole('radio', { name: /Roads and pavements/ })).toBeVisible();
  await expect(form.getByLabel(/^Address or place/)).toBeVisible();
  await expect(form.getByRole('button', { name: 'Close' })).toBeVisible();
  await form.getByLabel(/^What happened/).fill('Broken pavement');
  await form.getByRole('button', { name: 'Close' }).click();
  const discard = page.getByRole('alertdialog', { name: 'Discard this report?' });
  await expect(discard).toBeVisible();
  await discard.getByRole('button', { name: 'Discard', exact: true }).click();
  await expect(form).not.toBeVisible();
});

test('uploads the photo before submitting and shows the 112 notice for an emergency', async ({
  page,
}) => {
  const form = await openReportForm(page);
  let uploaded: Buffer | null = null;
  const { promise: uploadAllowed, resolve: releaseUpload } = Promise.withResolvers<void>();
  const cors = {
    'Access-Control-Allow-Origin': new URL(page.url()).origin,
    'Access-Control-Allow-Methods': 'PUT',
    'Access-Control-Allow-Headers': 'content-type',
  };
  // WebKit's intercepted requests omit File bodies. Inspect the bytes at the receiver.
  const storage = createServer((request, result) => {
    if (request.method === 'OPTIONS') {
      result.writeHead(204, cors).end();
      return;
    }
    if (request.method !== 'PUT' || request.url !== '/report.png') {
      result.writeHead(404, cors).end();
      return;
    }
    const chunks: Buffer[] = [];
    request.on('data', (buffer: Buffer) => chunks.push(buffer));
    request.on('end', () => {
      uploaded = Buffer.concat(chunks);
      void uploadAllowed.then(() => result.writeHead(204, cors).end());
    });
  });
  storage.listen(0, '127.0.0.1');
  await once(storage, 'listening');
  try {
    const endpoint = storage.address();
    if (endpoint === null || typeof endpoint === 'string') throw new Error('Expected a TCP port');
    await page.route('**/api/mieszkaniec/obrazy/uploads', async (route) => {
      expect(route.request().postDataJSON()).toMatchObject({
        mimeType: 'image/png',
        sizeBytes: png.byteLength,
        checksumSha256: createHash('sha256').update(png).digest('hex'),
      });
      await route.fulfill({
        status: 201,
        json: {
          uploadId,
          uploadUrl: `http://127.0.0.1:${endpoint.port}/report.png`,
          method: 'PUT',
          headers: { 'content-type': 'image/png' },
          expiresAt: '2030-01-01T00:00:00.000Z',
        },
      });
    });
    await page.route(`**${reportPath}`, async (route) => {
      expect(uploaded).toEqual(png);
      expect(route.request().postDataJSON()).toMatchObject({
        zdjecie_incydentu_zglaszanego_upload_id: uploadId,
      });
      await route.fulfill({ status: 201, json: response('emergency') });
    });
    await attachPhoto(form);
    await form.getByRole('button', { name: 'Wyślij zgłoszenie' }).click();
    await expect.poll(() => uploaded).toEqual(png);
    await expect(form.getByRole('button', { name: 'Zamknij' })).toBeDisabled();
    await expect(form.getByLabel(/^Co się stało/)).toBeDisabled();
    await page.keyboard.press('Escape');
    await expect(form).toBeVisible();
    await expect(page.getByRole('alertdialog')).toHaveCount(0);
    releaseUpload();
    await expect(page.getByRole('alertdialog')).toContainText(
      'Zgłoszenie przyjęte. Zadzwoń na 112',
    );
  } finally {
    releaseUpload();
    await new Promise<void>((resolve, reject) => {
      storage.close((error) => {
        if (error) reject(error);
        else resolve();
      });
    });
  }
});

test('shows an error when report submission fails', async ({ page }) => {
  await page.route(`**${reportPath}`, (route) =>
    route.fulfill({ status: 503, json: { error: 'Unavailable' } }),
  );
  const form = await openReportForm(page);
  await form.getByRole('button', { name: 'Wyślij zgłoszenie' }).click();
  const failure = page.getByRole('alertdialog');
  await expect(failure).toContainText('Błąd wysyłania');
  await failure.getByRole('button', { name: 'Wróć do formularza' }).click();
  await expect(failure).not.toBeVisible();
  // A failed submission keeps everything the resident entered.
  await expect(form.getByLabel(/^Adres lub miejsce/)).toHaveValue(address);
  await expect(form.getByLabel(/^Co się stało/)).toHaveValue(description);
});
