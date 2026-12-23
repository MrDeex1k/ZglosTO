// oxlint-disable-next-line import/no-unassigned-import
import '../../global.css';
// oxlint-disable-next-line import/no-unassigned-import
import '@/performance/runtime-clock';

import { type ErrorBoundaryProps } from 'expo-router';
import { Stack } from 'expo-router/stack';
import { useTranslation } from 'react-i18next';
import { Platform, StatusBar } from 'react-native';

import { canAccessPublicIncidents, canAccessRole } from '@/auth/route-access';
import { useSession } from '@/auth/session-provider';
import { StatePanel } from '@/components/feedback/state-panel';
import { SafeAreaView } from '@/components/ui/native';
import { useRuntimeConfig } from '@/config/runtime-config';
import { MobileProviders } from '@/providers/mobile-providers';
import {
  ConfigurationErrorScreen,
  ConfigurationLoadingScreen,
} from '@/screens/configuration-gate-screen';
import { AppFontsProvider } from '@/theme/fonts';
import { ThemeProvider } from '@/theme/theme-provider';

function RootNavigator() {
  const runtime = useRuntimeConfig();
  const { session } = useSession();
  const { t } = useTranslation();

  if (runtime.status === 'loading') return <ConfigurationLoadingScreen />;
  if (runtime.status === 'error') return <ConfigurationErrorScreen state={runtime} />;

  return (
    <ThemeProvider config={runtime.config}>
      <StatusBar barStyle="dark-content" />
      <Stack screenOptions={{ headerBackButtonDisplayMode: 'minimal' }}>
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="open/incidents/[id]" options={{ headerShown: false }} />
        <Stack.Screen
          name="auth/email-verified"
          options={{ title: t(($) => $.mobile.emailVerification.routeTitle) }}
        />
        <Stack.Screen
          name="+not-found"
          options={{ headerShown: false, title: t(($) => $.mobile.routes.notFoundTitle) }}
        />
        <Stack.Protected guard={session.status !== 'authenticated'}>
          <Stack.Screen name="(auth)" options={{ headerShown: false }} />
        </Stack.Protected>
        <Stack.Protected guard={canAccessPublicIncidents(session)}>
          <Stack.Screen
            name="incidents/[id]"
            options={{ title: t(($) => $.mobile.incidentDetails.title) }}
          />
          <Stack.Screen
            name="report/new"
            options={{
              presentation: Platform.OS === 'ios' ? 'formSheet' : 'modal',
              sheetAllowedDetents: [1],
              sheetGrabberVisible: true,
              headerShown: false,
              title: t(($) => $.mobile.reportIncident.routeTitle),
            }}
          />
          <Stack.Screen name="settings" options={{ headerShown: false }} />
          <Stack.Screen name="support" options={{ headerShown: false }} />
          <Stack.Screen name="legal" options={{ headerShown: false }} />
        </Stack.Protected>
        <Stack.Protected guard={canAccessRole(session, 'resident')}>
          <Stack.Screen name="(resident)" options={{ headerShown: false }} />
        </Stack.Protected>
        <Stack.Protected guard={canAccessRole(session, 'service')}>
          <Stack.Screen name="(service)" options={{ headerShown: false }} />
        </Stack.Protected>
      </Stack>
    </ThemeProvider>
  );
}

export function ErrorBoundary({ retry }: ErrorBoundaryProps) {
  const { t } = useTranslation();
  return (
    <SafeAreaView className="flex-1 justify-center bg-canvas p-6">
      <StatePanel
        actionLabel={t(($) => $.mobile.publicFeed.retry)}
        description={t(($) => $.mobile.publicFeed.errorDescription)}
        onAction={retry}
        title={t(($) => $.mobile.publicFeed.errorTitle)}
      />
    </SafeAreaView>
  );
}

export default function RootLayout() {
  return (
    <MobileProviders>
      <AppFontsProvider>
        <RootNavigator />
      </AppFontsProvider>
    </MobileProviders>
  );
}
