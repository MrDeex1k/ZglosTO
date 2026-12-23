import { AppShell } from '../../components/AppShell';
import { LoginForm } from '../../components/LoginForm';
import { useAppRouteState } from '../app-route-state';

export function LoginRouteView({ redirectPath }: Readonly<{ redirectPath: string | null }>) {
  const state = useAppRouteState();

  return (
    <AppShell navigation={state.navigation}>
      <LoginForm
        onRegisterClick={state.navigateToRegister}
        onLoginSuccess={(role) => state.completeAuthentication(role, redirectPath)}
      />
    </AppShell>
  );
}
