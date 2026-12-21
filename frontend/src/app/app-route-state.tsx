/* oxlint-disable react/jsx-no-constructed-context-values -- React Compiler stabilizuje wartość bez ręcznego useMemo. */
import type {
  IncidentStatusCode,
  ServiceIncidentStatisticsItem,
  UserRole,
} from '@zglosto/contracts';
import { isUserRole } from '@zglosto/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate, useRouter, useRouterState } from '@tanstack/react-router';
import { Loader2 } from 'lucide-react';
import {
  createContext,
  useContext,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from 'react';

import type { IncidentPagination } from '../components/IncidentPageControls';
import type { NavigationProps } from '../components/AppShell';
import { Toaster } from '../components/ui/sonner';
import { useIncidentData } from '../hooks/use-incident-data';
import { signOut, useSession, type AuthSession } from '../lib/auth-client';
import { incidentQueryKeys } from '../queries/incidents';
import type { Incident, ServiceIncident } from '../types/incident';
import { getDashboardPath, operationsSessionKey } from './app-route-paths';
import { homePathForUser, isProtectedPath, parseLocalRedirect } from './route-access';

interface AppRouteState {
  navigation: NavigationProps;
  isLoggedIn: boolean;
  userRole: UserRole;
  userEmail: string;
  isEmailVerified: boolean;
  serviceKey: string | null;
  incidents: Incident[];
  residentIncidents: Incident[];
  residentPagination: IncidentPagination;
  serviceIncidents: ServiceIncident[];
  servicePagination: IncidentPagination;
  serviceStatistics: ServiceIncidentStatisticsItem[] | undefined;
  isLoadingIncidents: boolean;
  incidentsError: boolean;
  retryIncidents: () => void;
  isReportDialogOpen: boolean;
  setIsReportDialogOpen: Dispatch<SetStateAction<boolean>>;
  visibleIncidents: number;
  showAllVisibleIncidents: () => void;
  serviceStatusFilter: 'ALL' | IncidentStatusCode;
  setServiceStatusFilter: Dispatch<SetStateAction<'ALL' | IncidentStatusCode>>;
  selectedIncident: Incident | null;
  isDetailsDialogOpen: boolean;
  setIsDetailsDialogOpen: Dispatch<SetStateAction<boolean>>;
  openIncident: (incident: Incident) => void;
  navigateToLogin: () => void;
  navigateToRegister: () => void;
  navigateToDashboard: (role: UserRole) => void;
  completeAuthentication: (role: UserRole, redirectPath: string | null) => Promise<void>;
}

const AppRouteStateContext = createContext<AppRouteState | null>(null);

export function AppRouteStateProvider({ children }: Readonly<{ children: ReactNode }>) {
  const { data: session, isPending } = useSession();
  return (
    <ScopedAppRouteStateProvider
      key={sessionScope(session)}
      session={session}
      isSessionLoading={isPending}
    >
      {children}
    </ScopedAppRouteStateProvider>
  );
}

interface SessionAppRouteStateProps {
  children: ReactNode;
  session: AuthSession | null;
  isSessionLoading?: boolean;
  operations?: boolean;
}

export function SessionAppRouteStateProvider(props: Readonly<SessionAppRouteStateProps>) {
  return <ScopedAppRouteStateProvider key={sessionScope(props.session)} {...props} />;
}

function sessionScope(session: AuthSession | null): string {
  // Remount local dialogs/forms at the session boundary: query eviction alone does
  // not discard a selected private incident or an unfinished report from React state.
  return JSON.stringify([
    session?.session.id ?? null,
    session?.user.id ?? null,
    session?.user.uprawnienia ?? null,
    session?.user.serviceKey ?? null,
  ]);
}

function ScopedAppRouteStateProvider({
  children,
  session,
  isSessionLoading = false,
  operations = false,
}: Readonly<SessionAppRouteStateProps>) {
  const pathname = useRouterState({
    select: (state) => state.location.pathname.replace(/\/+$/, '') || '/',
  });
  const navigate = useNavigate();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [isReportDialogOpen, setIsReportDialogOpen] = useState(false);
  const [visibleIncidents, setVisibleIncidents] = useState(5);
  const [selectedIncident, setSelectedIncident] = useState<Incident | null>(null);
  const [isDetailsDialogOpen, setIsDetailsDialogOpen] = useState(false);
  const [serviceStatusFilter, setServiceStatusFilter] = useState<'ALL' | IncidentStatusCode>('ALL');
  const sessionUser = session?.user;
  const isLoggedIn = Boolean(sessionUser);
  const userEmail = sessionUser?.email ?? '';
  const userRole: UserRole = isUserRole(sessionUser?.uprawnienia)
    ? sessionUser.uprawnienia
    : 'mieszkaniec';
  const {
    incidents,
    residentIncidents,
    residentPagination,
    serviceIncidents,
    servicePagination,
    serviceStatistics,
    isLoadingIncidents,
    incidentsError,
    retryIncidents,
  } = useIncidentData({
    pathname: operations ? getDashboardPath(userRole) : pathname,
    isLoggedIn,
    userEmail,
    userRole,
    ...(serviceStatusFilter === 'ALL' ? {} : { serviceStatusFilter }),
    serviceKey: sessionUser?.serviceKey ?? null,
  });
  const navigateToLogin = () => {
    void navigate({ to: '/login' });
  };
  const navigateToRegister = () => {
    void navigate({ to: '/register' });
  };
  const navigateToDashboard = (role: UserRole) => {
    void navigate({ to: getDashboardPath(role) });
  };
  const navigateHome = () => {
    void navigate({
      to: homePathForUser(isLoggedIn ? { role: userRole } : null),
    });
  };
  const navigateCurrentUserToDashboard = () => {
    navigateToDashboard(userRole);
  };
  const logout = async () => {
    await signOut();
    queryClient.removeQueries({ queryKey: incidentQueryKeys.private });
    if (operations) {
      await queryClient.invalidateQueries({ queryKey: operationsSessionKey });
      return;
    }
    await router.invalidate();
    await navigate({ to: '/' });
  };
  const completeAuthentication = async (role: UserRole, redirectPath: string | null) => {
    await router.invalidate();
    const safeRedirectPath = parseLocalRedirect(redirectPath);
    if (safeRedirectPath !== null) {
      router.history.replace(safeRedirectPath);
      return;
    }
    await navigate({ to: getDashboardPath(role), replace: true });
  };
  const navigation: NavigationProps = {
    operations,
    isLoggedIn,
    userRole,
    onLoginClick: navigateToLogin,
    onHomeClick: navigateHome,
    onDashboardClick: navigateCurrentUserToDashboard,
    onLogoutClick: logout,
  };
  const openIncident = (incident: Incident) => {
    setSelectedIncident(incident);
    setIsDetailsDialogOpen(true);
  };
  const showAllVisibleIncidents = () => setVisibleIncidents(15);
  const value: AppRouteState = {
    navigation,
    isLoggedIn,
    userRole,
    userEmail,
    isEmailVerified: sessionUser?.emailVerified === true,
    serviceKey: sessionUser?.serviceKey ?? null,
    incidents,
    residentIncidents,
    residentPagination,
    serviceIncidents,
    servicePagination,
    serviceStatistics,
    isLoadingIncidents,
    incidentsError,
    retryIncidents,
    isReportDialogOpen,
    setIsReportDialogOpen,
    visibleIncidents,
    showAllVisibleIncidents,
    serviceStatusFilter,
    setServiceStatusFilter,
    selectedIncident,
    isDetailsDialogOpen,
    setIsDetailsDialogOpen,
    openIncident,
    navigateToLogin,
    navigateToRegister,
    navigateToDashboard,
    completeAuthentication,
  };

  // Public views stay usable while the session loads or when the auth service is down.
  if (isSessionLoading && isProtectedPath(pathname)) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="text-center">
          <Loader2 className="h-8 w-8 animate-spin text-brand-primary mx-auto mb-4 motion-reduce:animate-none" />
          <p className="text-muted-foreground">Ładowanie…</p>
        </div>
      </div>
    );
  }

  return (
    <AppRouteStateContext.Provider value={value}>
      {children}
      <Toaster />
    </AppRouteStateContext.Provider>
  );
}

export function useAppRouteState(): AppRouteState {
  const context = useContext(AppRouteStateContext);
  if (context === null) {
    throw new Error('useAppRouteState must be used inside AppRouteStateProvider');
  }
  return context;
}
