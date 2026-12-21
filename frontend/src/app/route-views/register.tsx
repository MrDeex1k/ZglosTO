import { AppShell } from '../../components/AppShell';
import { RegisterForm } from '../../components/RegisterForm';
import { useAppRouteState } from '../app-route-state';

export function RegisterRouteView() {
  const state = useAppRouteState();

  return (
    <AppShell navigation={state.navigation}>
      <RegisterForm
        onLoginClick={state.navigateToLogin}
        onRegisterSuccess={(role) => state.completeAuthentication(role, null)}
      />
    </AppShell>
  );
}
