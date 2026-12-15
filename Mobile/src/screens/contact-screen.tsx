import { ScrollView, View, SafeAreaView } from '@/components/ui/native';
import * as Linking from 'expo-linking';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
import { BackButton } from '@/components/ui/back-button';
import { Card } from '@/components/ui/card';
import { Text } from '@/components/ui/text';
import { useRuntimeConfig } from '@/config/runtime-config';
import { createEmailLink, createPhoneLink } from '@/features/support/contact-links';
import { useLocale } from '@/i18n/i18n-provider';
import { mobileTokens } from '@/theme/tokens';

/** Trailing glyph that names where a contact action leads: mail, phone or the browser. */
function ContactActionIcon({ name }: { name: SymbolViewProps['name'] }) {
  return <SymbolView name={name} size={18} tintColor={mobileTokens.colors.muted} />;
}

export function ContactScreen() {
  const runtime = useRuntimeConfig();
  if (runtime.status !== 'ready') return null;
  return <ReadyContactScreen runtime={runtime} />;
}

function ReadyContactScreen({
  runtime,
}: {
  runtime: Extract<ReturnType<typeof useRuntimeConfig>, { status: 'ready' }>;
}) {
  const { locale } = useLocale();
  const { t } = useTranslation();
  const [linkError, setLinkError] = useState(false);
  const { contact } = runtime.config;
  const phone = contact.phone;
  const website = contact.website;

  const openLink = (url: string) => {
    setLinkError(false);
    void Linking.openURL(url).catch(() => {
      setLinkError(true);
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
            {t(($) => $.mobile.contact.title)}
          </Text>
          <Text className="text-lg text-muted">{t(($) => $.mobile.contact.description)}</Text>
        </View>

        <Card className="gap-4">
          <View className="gap-1">
            <Text variant="caption">{t(($) => $.mobile.contact.address)}</Text>
            <Text>{contact.address[locale]}</Text>
          </View>
          {contact.officeHours === null ? null : (
            <View className="gap-1">
              <Text variant="caption">{t(($) => $.mobile.contact.officeHours)}</Text>
              <Text>{contact.officeHours[locale]}</Text>
            </View>
          )}
          <Button
            onPress={() => openLink(createEmailLink(contact.email))}
            trailingIcon={<ContactActionIcon name={{ android: 'mail', ios: 'envelope' }} />}
            variant="secondary"
          >
            {`${t(($) => $.mobile.contact.email)}: ${contact.email}`}
          </Button>
          {phone === null ? null : (
            <Button
              onPress={() => openLink(createPhoneLink(phone))}
              trailingIcon={<ContactActionIcon name={{ android: 'call', ios: 'phone' }} />}
              variant="secondary"
            >
              {`${t(($) => $.mobile.contact.phone)}: ${phone}`}
            </Button>
          )}
          {website === null ? null : (
            <Button
              onPress={() => openLink(website)}
              trailingIcon={
                <ContactActionIcon
                  name={{ android: 'open_in_new', ios: 'arrow.up.right.square' }}
                />
              }
              variant="secondary"
            >
              {t(($) => $.mobile.contact.website)}
            </Button>
          )}
        </Card>

        {linkError ? (
          <Text accessibilityLiveRegion="polite" className="text-danger">
            {t(($) => $.mobile.contact.linkError)}
          </Text>
        ) : null}

        <BackButton />
      </ScrollView>
    </SafeAreaView>
  );
}
