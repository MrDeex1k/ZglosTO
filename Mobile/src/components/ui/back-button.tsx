import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';

/** Bottom-of-page return for screens that show their own title instead of a navigation bar. */
export function BackButton() {
  const { t } = useTranslation();
  return (
    <Button
      onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
      variant="subtle"
    >
      {t(($) => $.common.back)}
    </Button>
  );
}
