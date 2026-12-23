import type { UserRole } from '@zglosto/contracts';

import { Footer } from './Footer';
import { Header } from './Header';
import { OperationsShell } from './OperationsShell';

export interface NavigationProps {
  operations?: boolean;
  isLoggedIn: boolean;
  userRole: UserRole;
  onLoginClick: () => void;
  onHomeClick: () => void;
  onDashboardClick: () => void;
  onLogoutClick: () => Promise<void>;
}

export function AppShell({
  navigation,
  children,
}: {
  navigation: NavigationProps;
  children: React.ReactNode;
}) {
  if (navigation.operations) {
    return <OperationsShell onLogout={navigation.onLogoutClick}>{children}</OperationsShell>;
  }
  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <Header {...navigation} />
      {children}
      <Footer />
    </div>
  );
}
