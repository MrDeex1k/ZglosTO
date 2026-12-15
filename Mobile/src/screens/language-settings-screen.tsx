import { ScrollView, View, SafeAreaView } from '@/components/ui/native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { BackButton } from '@/components/ui/back-button';
import { Card } from '@/components/ui/card';
import { LanguageMenu } from '@/components/ui/language-menu';
import { Text } from '@/components/ui/text';
import { useLocale } from '@/i18n/i18n-provider';

export function LanguageSettingsScreen() {
  const { locale, setLocale } = useLocale();
  const { t } = useTranslation();
  const [state, setState] = useState<'error' | 'idle' | 'saving' | 'saved'>('idle');

  const changeLocale = (nextLocale: 'en' | 'pl-PL') => {
    if (nextLocale === locale || state === 'saving') return;
    setState('saving');
    void setLocale(nextLocale)
      .then(() => {
        setState('saved');
        return undefined;
      })
      .catch(() => {
        setState('error');
      });
  };

  return (
    <SafeAreaView className="flex-1 bg-canvas" edges={['top', 'left', 'right', 'bottom']}>
      <ScrollView
        contentContainerClassName="mx-auto w-full max-w-xl gap-6 px-6 py-8"
        contentInsetAdjustmentBehavior="automatic"
      >
        <View className="gap-2">
          <Text accessibilityRole="header" variant="title">
            {t(($) => $.mobile.languageSettings.title)}
          </Text>
          <Text className="text-lg text-muted">
            {t(($) => $.mobile.languageSettings.description)}
          </Text>
        </View>

        <Card className="flex-row items-center justify-between gap-3 py-3">
          <Text className="font-semibold">{t(($) => $.common.language)}</Text>
          <LanguageMenu
            disabled={state === 'saving'}
            label={t(($) => $.mobile.languageSettings.title)}
            onSelect={changeLocale}
            options={[
              { label: t(($) => $.common.polish), value: 'pl-PL' },
              { label: t(($) => $.common.english), value: 'en' },
            ]}
            selected={locale}
          />
        </Card>

        {state === 'saved' ? (
          <Text accessibilityLiveRegion="polite" className="text-success">
            {t(($) => $.mobile.languageSettings.saved)}
          </Text>
        ) : null}
        {state === 'error' ? (
          <Text accessibilityLiveRegion="polite" className="text-danger">
            {t(($) => $.mobile.languageSettings.error)}
          </Text>
        ) : null}

        <BackButton />
      </ScrollView>
    </SafeAreaView>
  );
}
