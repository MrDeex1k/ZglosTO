import { Pressable, View } from '@/components/ui/native';
import type { CurrentIncidentListItemDto } from '@zglosto/contracts';
import { DEPLOYMENT_TIMEZONE, formatDateTime } from '@zglosto/i18n';
import { Link } from 'expo-router';

import { useTranslation } from 'react-i18next';

import { formatIncidentStatusLabel, StatusTrackMini } from '@/components/incidents/status-track';
import { Card } from '@/components/ui/card';
import { Text } from '@/components/ui/text';
import { useLocale } from '@/i18n/i18n-provider';

export function ServiceIncidentCard({ incident }: { incident: CurrentIncidentListItemDto }) {
  const { locale } = useLocale();
  const { t } = useTranslation();
  const statusLabel = formatIncidentStatusLabel(t, incident.status_incydentu);

  return (
    <Link
      asChild
      href={{ pathname: '/service/incidents/[id]', params: { id: incident.id_zgloszenia } }}
    >
      <Pressable
        accessibilityHint={t(($) => $.mobile.service.openDetailsHint)}
        accessibilityLabel={`${incident.opis_zgloszenia}. ${statusLabel}. ${incident.adres_zgloszenia}`}
        accessibilityRole="button"
        className="active:opacity-75"
      >
        <Card className="gap-2.5">
          <View className="flex-row flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <StatusTrackMini label={statusLabel} status={incident.status_incydentu} />
            <Text className="text-right" variant="caption">
              {incident.sprawdzenie_incydentu
                ? t(($) => $.mobile.service.verified)
                : t(($) => $.mobile.service.unverified)}
            </Text>
          </View>
          <Text className="text-lg font-bold leading-[1.4]" numberOfLines={3}>
            {incident.opis_zgloszenia}
          </Text>
          <Text className="text-muted" numberOfLines={2}>
            {incident.adres_zgloszenia}
          </Text>
          <Text variant="caption">
            {formatDateTime(incident.data_godzina_zgloszenia, locale, DEPLOYMENT_TIMEZONE)}
          </Text>
        </Card>
      </Pressable>
    </Link>
  );
}
