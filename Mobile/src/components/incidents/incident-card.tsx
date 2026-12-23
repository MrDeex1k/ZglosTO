import { Pressable, View } from '@/components/ui/native';
import type { CurrentResolvedIncidentDto, PublicWhiteLabelConfig } from '@zglosto/contracts';
import { DEPLOYMENT_TIMEZONE, formatDateTime } from '@zglosto/i18n';
import { Link } from 'expo-router';

import { useTranslation } from 'react-i18next';

import { StatusTrackMini } from '@/components/incidents/status-track';
import { Card } from '@/components/ui/card';
import { Text } from '@/components/ui/text';
import { useLocale } from '@/i18n/i18n-provider';

interface IncidentCardProps {
  config: PublicWhiteLabelConfig;
  incident: CurrentResolvedIncidentDto;
}

function serviceLabel(
  config: PublicWhiteLabelConfig,
  serviceKey: string,
  locale: 'en' | 'pl-PL',
): string {
  return (
    config.services.find((service) => service.key === serviceKey)?.shortLabel[locale] ?? serviceKey
  );
}

export function IncidentCard({ config, incident }: IncidentCardProps) {
  const { locale } = useLocale();
  const { t } = useTranslation();
  const label = serviceLabel(config, incident.typ_sluzby, locale);

  return (
    <Link asChild href={{ pathname: '/incidents/[id]', params: { id: incident.id_zgloszenia } }}>
      <Pressable
        accessibilityHint={t(($) => $.mobile.publicFeed.openDetailsHint)}
        accessibilityLabel={`${incident.opis_zgloszenia}. ${incident.adres_zgloszenia}. ${label}`}
        accessibilityRole="button"
        className="active:opacity-75"
      >
        <Card className="gap-2.5">
          <View className="flex-row flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <StatusTrackMini status="resolved" />
            <Text className="shrink text-right" variant="caption">
              {label}
            </Text>
          </View>
          <Text className="text-lg font-bold leading-[1.4]" numberOfLines={3}>
            {incident.opis_zgloszenia}
          </Text>
          <Text className="text-muted" numberOfLines={2}>
            {incident.adres_zgloszenia}
          </Text>
          <Text variant="caption">
            {t(($) => $.mobile.publicFeed.resolvedAt)}{' '}
            {formatDateTime(incident.data_godzina_rozwiazania, locale, DEPLOYMENT_TIMEZONE)}
          </Text>
        </Card>
      </Pressable>
    </Link>
  );
}
