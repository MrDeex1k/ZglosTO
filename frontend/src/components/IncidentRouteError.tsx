import { useRouter, type ErrorComponentProps } from '@tanstack/react-router';
import { AlertTriangle } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { useAppRouteState } from '../app/app-route-state';
import { AppShell } from './AppShell';
import { Button } from './ui/button';

export function IncidentRouteError(_props: ErrorComponentProps) {
  const { t } = useTranslation();
  const router = useRouter();
  const { navigation } = useAppRouteState();

  return (
    <AppShell navigation={navigation}>
      <main className="container mx-auto flex min-h-[50vh] items-center justify-center px-4">
        <div role="alert" className="max-w-md space-y-4 text-center">
          <AlertTriangle aria-hidden="true" className="mx-auto size-10 text-warning" />
          <h1 className="text-xl font-semibold">{t(($) => $.incidents.management.loadFailed)}</h1>
          <p className="text-sm text-muted-foreground">{t(($) => $.home.loadError)}</p>
          <Button
            type="button"
            onClick={() => {
              void router.invalidate();
            }}
          >
            {t(($) => $.home.retry)}
          </Button>
        </div>
      </main>
    </AppShell>
  );
}
