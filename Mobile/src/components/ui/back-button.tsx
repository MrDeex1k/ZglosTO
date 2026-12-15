import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
import { mobileTokens } from '@/theme/tokens';

interface BackButtonProps {
  disabled?: boolean;
  /** Defaults to the generic "Back". */
  label?: string;
  /** Defaults to the previous screen, or the start screen when there is none. */
  onPress?: () => void;
}

/** The one style for every "go back" action: a bordered secondary button with a leading chevron. */
export function BackButton({ disabled = false, label, onPress }: BackButtonProps) {
  const { t } = useTranslation();
  return (
    <Button
      disabled={disabled}
      icon={
        <SymbolView
          name={{ android: 'arrow_back', ios: 'chevron.backward' }}
          size={16}
          tintColor={mobileTokens.colors.foreground}
          weight="semibold"
        />
      }
      onPress={onPress ?? (() => (router.canGoBack() ? router.back() : router.replace('/')))}
      variant="secondary"
    >
      {label ?? t(($) => $.common.back)}
    </Button>
  );
}
