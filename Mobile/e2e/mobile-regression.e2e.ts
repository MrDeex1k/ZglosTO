import { beforeEach, test, type Device } from '@e2e-dev/mobile';
import { credentials, expect, type Locator, type Screen } from 'e2e';

const expoURL =
  process.env.EXPO_DEV_CLIENT_URL ??
  'exp+zglosto://expo-development-client/?url=http%3A%2F%2Flocalhost%3A8081&disableAutoLaunch=1';
const publicLink = 'zglosto://open/incidents/00000000-0000-4000-8000-000000000076?target=public';
const publicIncident = /Uszkodzony znak przy przejściu dla pieszych został wymieniony/;
const serviceHeading = /^(Panel służby|Service dashboard): Zarząd Dróg Miejskich$/;
const adminHeading = /^(Panel Administratora niedostępny|Administrator Dashboard unavailable)$/;
const residentHeading = /^(Moje zgłoszenia|My reports)$/;
const reportHeading = /^(Szczegóły zgłoszenia|Report details)$/;
const publicFeed = 'public-incidents-ready';
const allowExternalLink = /^(Open|Otwórz)$/;
const declineSavedPassword = /^(Nie teraz|Not Now)$/;
const openDashboard = /^(Otwórz panel|Open dashboard)$/;
const roleHeadings = { resident: residentHeading, service: serviceHeading, admin: adminHeading };

async function openPublicReport(device: Device, screen: Screen) {
  await device.openLink(publicLink);
  const allowLink = screen.getByRole('button', { name: allowExternalLink });
  if (await allowLink.isVisible()) await allowLink.tap();
}

async function logoutAndCheckPublicFeed(screen: Screen) {
  const signOut = screen.getByText(/^(Wyloguj się|Sign out)$/i);
  // The iOS tab bar covers the button until the list reaches its end.
  await screen.scrollTo('bottom');
  await signOut.tap();
  await expect(screen.getByText(publicIncident)).toBeVisible({ timeout: 30_000 });
}

async function fillField(fill: () => Promise<unknown>) {
  try {
    await fill();
  } catch (error: unknown) {
    if (
      !(error instanceof Error) ||
      !/text entry read-back did not match|no text input found at the provided coordinates/.test(
        error.message,
      )
    ) {
      throw error;
    }
    await fill();
  }
}

async function tapIfShown(target: Locator) {
  // System sheets may appear a few seconds after the action that causes them.
  const shown = await target.waitFor({ timeout: 8_000 }).then(
    () => true,
    () => false,
  );
  if (shown) await target.tap();
}

async function declinePasswordSheet(screen: Screen) {
  await tapIfShown(screen.getByText(declineSavedPassword).first());
}

async function logIn(screen: Screen, device: Device, role: 'resident' | 'service' | 'admin') {
  const account = credentials.user(role);
  const email = screen.getByTestId('login-email');
  const password = screen.getByTestId('login-password');
  const ios = process.env.AGENT_DEVICE_PLATFORM === 'ios';

  await screen.getByText(/^(Zaloguj się|Sign in)$/i).tap();
  await expect(email).toBeVisible();
  await fillField(() => email.fill(account.username));
  if (ios) await email.press('Enter');
  await fillField(() => password.fill(account.password));
  if (ios) {
    // Submit through the keyboard to avoid moving form controls during keyboard animations.
    await password.press('Enter');
  } else {
    await screen.getByTestId('login-submit').tap();
    await device.dismissKeyboard();
  }
  if (ios) await declinePasswordSheet(screen);
  const signedIn = screen.getByText(roleHeadings[role]).first();
  await expect(signedIn).toBeVisible({ timeout: 30_000 });
}

async function openApp(device: Device, screen: Screen) {
  await device.openLink(expoURL);
  const debugLauncher = screen.getByText('Development Build', { exact: true });
  const buttonPrompt = screen
    .getByTestId('com.android.permissioncontroller:id/permission_allow_button')
    .or(screen.getByText(allowExternalLink))
    .or(screen.getByText('Continue', { exact: true }))
    .or(screen.getByText('Close', { exact: true }))
    .or(screen.getByText(declineSavedPassword).first());
  const appScreen = screen
    .getByTestId(publicFeed)
    .or(screen.getByText(reportHeading).first())
    .or(screen.getByText(adminHeading).first())
    .or(screen.getByText(serviceHeading).first())
    .or(screen.getByText(residentHeading).first());
  const advanceStartup = async () => {
    await expect(buttonPrompt.or(debugLauncher).or(appScreen).first()).toBeVisible({
      timeout: 30_000,
    });
    if (await buttonPrompt.first().isVisible()) {
      await buttonPrompt.first().tap();
    } else if (await debugLauncher.isVisible()) {
      await device.openLink(expoURL);
    } else {
      return false;
    }
    return true;
  };
  for (let prompt = 0; prompt < 6; prompt += 1) {
    // Prompts arrive one at a time and can obscure the application underneath.
    // oxlint-disable-next-line no-await-in-loop
    if (!(await advanceStartup())) break;
  }
}

async function openAccount(screen: Screen) {
  await screen.getByText(/^(Konto i ustawienia|Account and settings)$/).tap();
  await expect(screen.getByText(/^(Diagnostyka|Diagnostics)$/)).toBeVisible();
}

async function chooseLanguage(screen: Screen, language: 'Polski' | 'English') {
  const menu =
    process.env.AGENT_DEVICE_PLATFORM === 'ios'
      ? screen.getByTestId('language-menu')
      : screen.getByText(/^(Polski|English) ▾$/);
  await menu.tap();
  await screen.getByText(language, { exact: true }).last().tap();
}

beforeEach(async ({ app, device, screen }) => {
  await app.clearState();
  await openApp(device, screen);
  const admin = screen.getByText(adminHeading).first();
  const signedIn = admin
    .or(screen.getByText(serviceHeading).first())
    .or(screen.getByText(residentHeading).first());
  const report = screen.getByText(reportHeading).first();
  const feed = screen.getByTestId(publicFeed);

  if (await report.isVisible()) await app.back();
  const dashboardLink = screen.getByText(openDashboard);
  if (await dashboardLink.isVisible()) {
    await dashboardLink.tap();
    await expect(signedIn.first()).toBeVisible();
  }
  if (await admin.isVisible()) {
    await screen.getByTestId('admin-mobile-sign-out').tap();
  } else if (
    (await screen.getByText(serviceHeading).first().isVisible()) ||
    (await screen.getByText(residentHeading).first().isVisible())
  ) {
    await logoutAndCheckPublicFeed(screen);
  }

  await expect(feed).toBeVisible({ timeout: 30_000 });
  await expect(screen.getByText(publicIncident)).toBeVisible();
});

test('opens the public report and shows the resident’s own reports after sign-in', async ({
  app,
  device,
  screen,
}) => {
  await openPublicReport(device, screen);
  await expect(screen.getByText(reportHeading).first()).toBeVisible();
  await expect(screen.getByText('ul. Lipowa 24', { exact: true }).first()).toBeVisible();
  await app.back();
  await logIn(screen, device, 'resident');
  await expect(screen.getByText(residentHeading).first()).toBeVisible({
    timeout: 30_000,
  });
  await expect(screen.getByText(/^(Witaj|Hello), Anna Kowalska$/).first()).toBeVisible();
  await expect(
    screen.getByText(/Głęboki ubytek w jezdni stwarza zagrożenie dla rowerzystów i kierowców/),
  ).toBeVisible();
  await logoutAndCheckPublicFeed(screen);
});

test('shows the assigned service queue and retains its boundary at a public link', async ({
  device,
  screen,
}) => {
  await logIn(screen, device, 'service');
  const heading = screen.getByText(serviceHeading).first();
  await expect(heading).toBeVisible({ timeout: 30_000 });
  await expect(screen.getByText(/^(Zarząd Dróg|Road Authority)$/)).toBeVisible();
  const incident = screen.getByText(
    /Zwężenie jezdni utrudnia przejazd autobusom komunikacji miejskiej/,
  );
  await screen.scrollUntilVisible(incident, { direction: 'down' });
  await expect(incident).toBeVisible();
  await expect(screen.getByTestId(publicFeed)).not.toBeVisible();
  await openPublicReport(device, screen);
  await expect(heading).toBeVisible();
  await logoutAndCheckPublicFeed(screen);
});

test('blocks the administrator panel on mobile, including at a public link', async ({
  device,
  screen,
}) => {
  await logIn(screen, device, 'admin');
  const heading = screen.getByText(adminHeading).first();
  await expect(heading).toBeVisible({ timeout: 30_000 });
  await expect(screen.getByText(/^(Wymagany komputer|Computer required)$/)).toBeVisible();
  await expect(screen.getByTestId(publicFeed)).not.toBeVisible();
  await expect(screen.getByText(serviceHeading).first()).not.toBeVisible();
  await expect(screen.getByText(/Otwórz panel webowy|Open web dashboard/)).not.toBeVisible();
  await openPublicReport(device, screen);
  await expect(heading).toBeVisible();
  await screen.getByTestId('admin-mobile-sign-out').tap();
  await expect(screen.getByText(publicIncident)).toBeVisible({ timeout: 30_000 });
});

test('validates the registration form and creates a resident account', async ({ screen }) => {
  const ios = process.env.AGENT_DEVICE_PLATFORM === 'ios';
  // `mobile:demo:seed` removes every account that matches this address pattern.
  const email = `e2e.resident.${Date.now()}@example.test`;
  const nameError = screen.getByText(/^(Podaj imię i nazwisko\.|Enter your full name\.)$/);
  const emailError = screen.getByText(
    /^(Podaj prawidłowy adres e-mail\.|Enter a valid email address\.)$/,
  );
  const passwordError = screen.getByText(
    /^(Hasło musi mieć co najmniej 8 znaków\.|The password must contain at least 8 characters\.)$/,
  );
  const privacyError = screen.getByText(
    /^(Akceptacja polityki prywatności jest wymagana\.|You must accept the privacy policy\.)$/,
  );
  const termsError = screen.getByText(
    /^(Akceptacja regulaminu jest wymagana\.|You must accept the terms of service\.)$/,
  );
  const submit = screen.getByTestId('registration-submit');

  await screen.getByText(/^(Zaloguj się|Sign in)$/i).tap();
  await screen.getByText(/^(Utwórz konto|Create account)$/).tap();
  await screen.scrollUntilVisible(submit, { direction: 'down' });
  await submit.tap();
  await expect(privacyError).toBeVisible();
  await expect(termsError).toBeVisible();
  await screen.scrollTo('top');
  await expect(nameError).toBeVisible();
  await expect(emailError).toBeVisible();
  await expect(passwordError).toBeVisible();

  const fields = [
    ['registration-name', 'Ewa Testowa'],
    ['registration-email', email],
    ['registration-password', `E2e-${crypto.randomUUID()}`],
  ] as const;
  for (const [testId, value] of fields) {
    const field = screen.getByTestId(testId);
    if (ios && testId === 'registration-password') {
      // iOS offers a generated password as soon as the field gets focus.
      // oxlint-disable-next-line no-await-in-loop
      await field.tap();
      // oxlint-disable-next-line no-await-in-loop
      await tapIfShown(screen.getByTestId('xmark'));
    }
    // The fields share one keyboard, so they are filled in order.
    // oxlint-disable-next-line no-await-in-loop
    await fillField(() => field.fill(value));
    // oxlint-disable-next-line no-await-in-loop
    await field.press('Enter');
  }
  // Submitting from the password field keeps the account blocked until both consents are given.
  await screen.scrollTo('bottom');
  await expect(privacyError).toBeVisible();
  await expect(termsError).toBeVisible();
  await expect(nameError).not.toBeVisible();
  await expect(emailError).not.toBeVisible();
  await expect(passwordError).not.toBeVisible();

  await screen.getByTestId('registration-privacy').tap();
  await screen.getByTestId('registration-terms').tap();
  await submit.tap();
  if (ios) await declinePasswordSheet(screen);
  await expect(screen.getByText(/^(Witaj|Hello), Ewa Testowa$/).first()).toBeVisible({
    timeout: 30_000,
  });
  await openAccount(screen);
  await expect(screen.getByText(email, { exact: true })).toBeVisible();
  await expect(
    screen.getByText(/^(Adres e-mail niezweryfikowany|Email address not verified)$/),
  ).toBeVisible();
  await logoutAndCheckPublicFeed(screen);
});

test('switches the language and shows the legal and contact screens in it', async ({
  app,
  device,
  screen,
}) => {
  await logIn(screen, device, 'resident');
  await openAccount(screen);
  await screen.getByText(/^(Język aplikacji|App language)$/).tap();
  await expect(
    screen.getByText(/^(Zmiana jest stosowana od razu|The change is applied immediately)/),
  ).toBeVisible();
  // The first choice makes the starting language known; it may already be Polish.
  await chooseLanguage(screen, 'Polski');
  await expect(screen.getByText(/^Zmiana jest stosowana od razu/)).toBeVisible();
  await chooseLanguage(screen, 'English');
  await expect(screen.getByText('The language has been saved.', { exact: true })).toBeVisible();
  await expect(screen.getByText(/^The change is applied immediately/)).toBeVisible();
  await app.back();

  await screen.getByText('Legal information', { exact: true }).tap();
  await expect(screen.getByText('Important information', { exact: true })).toBeVisible();
  await screen.getByText('Contact the operator', { exact: true }).tap();
  await expect(
    screen.getByText('Contact details for this municipal deployment.', { exact: true }),
  ).toBeVisible();
  await expect(screen.getByText('Address', { exact: true })).toBeVisible();
  await expect(screen.getByText(/^Email: \S+@\S+/).first()).toBeVisible();
  await app.back();
  await app.back();

  await screen.getByText('App language', { exact: true }).tap();
  await chooseLanguage(screen, 'Polski');
  await expect(screen.getByText('Język został zapisany.', { exact: true })).toBeVisible();
  await app.back();
  await screen.getByText('Informacje prawne', { exact: true }).tap();
  await expect(screen.getByText('Ważna informacja', { exact: true })).toBeVisible();
  await app.back();
  await logoutAndCheckPublicFeed(screen);
});

test('counts and filters the service queue by status', async ({ device, screen }) => {
  const reported = screen.getByText(/Głęboki ubytek w jezdni stwarza zagrożenie/);
  const inProgress = screen.getByText(/Zapadnięta nawierzchnia przy zatoce autobusowej/);
  const resolved = screen.getByText(publicIncident);
  const filters = [
    { id: 'reported', label: /^(Zgłoszone|Reported) \(2\)$/, visible: 2, incident: reported },
    {
      id: 'in_progress',
      label: /^(W naprawie|In progress) \(1\)$/,
      visible: 1,
      incident: inProgress,
    },
    { id: 'resolved', label: /^(Naprawione|Resolved) \(1\)$/, visible: 1, incident: resolved },
  ];

  await logIn(screen, device, 'service');
  await expect(screen.getByText(/^(Wszystkie|All) \(4\)$/)).toBeVisible();
  await expect(screen.getByText(/^(Widoczne: 4 z 4|Visible: 4 of 4)$/)).toBeVisible();
  for (const { id, label, visible, incident } of filters) {
    // Each filter replaces the previous one in the same list.
    /* oxlint-disable no-await-in-loop */
    await expect(screen.getByText(label)).toBeVisible();
    await screen.getByTestId(`service-filter-${id}`).tap();
    await expect(
      screen.getByText(new RegExp(`^(Widoczne: ${visible} z 4|Visible: ${visible} of 4)$`)),
    ).toBeVisible();
    await expect(incident).toBeVisible();
    for (const other of filters) {
      if (other.id !== id) await expect(other.incident).not.toBeVisible();
    }
    /* oxlint-enable no-await-in-loop */
  }
  await screen.getByTestId('service-filter-all').tap();
  await expect(screen.getByText(/^(Widoczne: 4 z 4|Visible: 4 of 4)$/)).toBeVisible();
  await logoutAndCheckPublicFeed(screen);
});

test('keeps the session after a restart until the resident signs out', async ({
  app,
  device,
  screen,
}) => {
  const dashboardLink = screen.getByText(openDashboard);
  const greeting = screen.getByText(/^(Witaj|Hello), Anna Kowalska$/).first();

  await logIn(screen, device, 'resident');
  await app.restart();
  await openApp(device, screen);
  // A restart opens the public feed; the dashboard link appears only for a restored session.
  await expect(dashboardLink).toBeVisible({ timeout: 30_000 });
  await dashboardLink.tap();
  await expect(greeting).toBeVisible({ timeout: 30_000 });

  await logoutAndCheckPublicFeed(screen);
  await app.restart();
  await openApp(device, screen);
  await expect(screen.getByText(/^(Zaloguj się|Sign in)$/i)).toBeVisible({ timeout: 30_000 });
  await expect(dashboardLink).not.toBeVisible();
});
