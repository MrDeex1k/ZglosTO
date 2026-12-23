import { Monitor } from 'lucide-react';

import { AdminPanel } from '../../components/AdminPanel';
import { AppShell } from '../../components/AppShell';
import { useAppRouteState } from '../app-route-state';

export function AdminDashboardRouteView() {
  const state = useAppRouteState();

  return (
    <AppShell navigation={state.navigation}>
      <div className="flex flex-1 flex-col">
        <AdminPanel owner={state.userEmail} />
      </div>
    </AppShell>
  );
}

export function AdminDeviceBlockedRouteView() {
  const state = useAppRouteState();

  return (
    <AppShell navigation={state.navigation}>
      <main className="container mx-auto flex flex-1 items-center justify-center px-4 py-12">
        <div className="max-w-lg text-center">
          <Monitor aria-hidden="true" className="mx-auto mb-6 size-14 text-brand-primary" />
          <h1 className="mb-4 text-foreground">Skorzystaj z komputera</h1>
          <p className="text-muted-foreground">
            Panel administratora jest obecnie dostępny tylko na komputerach. Otwórz aplikację na
            komputerze, aby zarządzać zgłoszeniami.
          </p>
        </div>
      </main>
    </AppShell>
  );
}
