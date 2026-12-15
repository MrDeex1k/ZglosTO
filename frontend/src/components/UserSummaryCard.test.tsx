import { createI18n } from '@zglosto/i18n';
import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { I18nextProvider } from 'react-i18next';
import { describe, expect, it } from 'vitest';

import { UserSummaryCard } from './UserSummaryCard';

async function render(element: ReactElement): Promise<string> {
  const i18n = await createI18n('pl-PL');
  return renderToStaticMarkup(<I18nextProvider i18n={i18n}>{element}</I18nextProvider>);
}

describe('UserSummaryCard', () => {
  it('renders the signed-in resident without a service row', async () => {
    const markup = await render(<UserSummaryCard displayName="Jan Kowalski" serviceLabel={null} />);

    expect(markup).toContain('Zalogowano jako:');
    expect(markup).toContain('Jan Kowalski');
    expect(markup).not.toContain('Służba:');
  });

  it('renders the service assigned to a service employee', async () => {
    const markup = await render(
      <UserSummaryCard
        displayName="Jakub Batycki Jr"
        serviceLabel="Miejskie Przedsiębiorstwo Energetyki Cieplnej"
      />,
    );

    expect(markup).toContain('Jakub Batycki Jr');
    expect(markup).toContain('Służba:');
    expect(markup).toContain('Miejskie Przedsiębiorstwo Energetyki Cieplnej');
  });
});
