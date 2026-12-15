import { Stack } from 'expo-router/stack';
import { useTranslation } from 'react-i18next';

export default function LegalLayout() {
  const { t } = useTranslation();
  return (
    <Stack>
      <Stack.Screen
        name="index"
        options={{ headerShown: false, title: t(($) => $.mobile.legal.routeTitle) }}
      />
    </Stack>
  );
}
