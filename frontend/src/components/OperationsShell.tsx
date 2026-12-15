import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { getCityIdentity } from '../config/white-label';
import { getCurrentLocale } from '../i18n';
import { CityEmblem } from './CityEmblem';
import { LanguageSwitcher } from './LanguageSwitcher';
import { Button } from './ui/button';

export function OperationsShell({
  children,
  onLogout,
}: Readonly<{ children: ReactNode; onLogout?: () => Promise<void> }>) {
  const { t } = useTranslation();
  const city = getCityIdentity(getCurrentLocale());

  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <header className="border-b border-border bg-card">
        <div className="flex items-center justify-between gap-4 px-4 py-3 lg:px-6">
          <div className="flex items-center gap-3">
            <CityEmblem className="size-9 shrink-0" />
            <span className="font-display text-lg font-extrabold tracking-tight text-foreground [font-stretch:112%]">
              {city.displayName}
            </span>
          </div>
          <div className="flex items-center gap-3">
            <LanguageSwitcher variant="compact" />
            {onLogout && (
              <Button variant="ghost" size="lg" onClick={() => void onLogout()}>
                {t(($) => $.navigation.logout)}
              </Button>
            )}
          </div>
        </div>
      </header>
      {children}
    </div>
  );
}
