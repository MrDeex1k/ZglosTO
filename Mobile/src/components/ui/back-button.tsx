import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
import { mobileTokens } from '@/theme/tokens';

/** Bottom-of-page return for screens that show their own title instead of a navigation bar. */
export function BackButton() {
  const { t } = useTranslation();
  return (
    <Button
      icon={
        <SymbolView
          name={{ android: 'arrow_back', ios: 'chevron.backward' }}
          size={16}
          tintColor={mobileTokens.colors.foreground}
          weight="semibold"
        />
      }
      onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
      variant="secondary"
    >
      {t(($) => $.common.back)}
    </Button>
  );
}
