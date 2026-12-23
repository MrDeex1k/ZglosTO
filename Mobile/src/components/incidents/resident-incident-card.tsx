import { Pressable, View } from '@/components/ui/native';
import type { CurrentIncidentListItemDto, PublicWhiteLabelConfig } from '@zglosto/contracts';
import { DEPLOYMENT_TIMEZONE, formatDateTime } from '@zglosto/i18n';
import { Link } from 'expo-router';

import { useTranslation } from 'react-i18next';

import { formatIncidentStatusLabel, StatusTrackMini } from '@/components/incidents/status-track';
import { Card } from '@/components/ui/card';
import { Text } from '@/components/ui/text';
import { useLocale } from '@/i18n/i18n-provider';

interface ResidentIncidentCardProps {
  config: PublicWhiteLabelConfig;
  incident: CurrentIncidentListItemDto;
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

export function ResidentIncidentCard({ config, incident }: ResidentIncidentCardProps) {
  const { locale } = useLocale();
  const { t } = useTranslation();
  const service = serviceLabel(config, incident.typ_sluzby, locale);
  const statusLabel = formatIncidentStatusLabel(t, incident.status_incydentu);

  return (
    <Link
      asChild
      href={{ pathname: '/resident/incidents/[id]', params: { id: incident.id_zgloszenia } }}
    >
      <Pressable
        accessibilityHint={t(($) => $.mobile.resident.openDetailsHint)}
        accessibilityLabel={`${incident.opis_zgloszenia}. ${statusLabel}. ${incident.adres_zgloszenia}. ${service}`}
        accessibilityRole="button"
        className="active:opacity-75"
      >
        <Card className="gap-2.5">
          <View className="flex-row flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <StatusTrackMini label={statusLabel} status={incident.status_incydentu} />
            <Text className="shrink text-right" variant="caption">
              {service}
            </Text>
          </View>

          <Text className="text-lg font-bold leading-[1.4]" numberOfLines={3}>
            {incident.opis_zgloszenia}
          </Text>
          <Text className="text-muted" numberOfLines={2}>
            {incident.adres_zgloszenia}
          </Text>

          <View className="gap-1.5 border-t border-border pt-2.5">
            <View className="flex-row justify-between gap-4">
              <Text variant="caption">{t(($) => $.mobile.resident.reportedAt)}</Text>
              <Text className="shrink text-right font-semibold">
                {formatDateTime(incident.data_godzina_zgloszenia, locale, DEPLOYMENT_TIMEZONE)}
              </Text>
            </View>
            {incident.data_godzina_rozwiazania === null ? null : (
              <View className="flex-row justify-between gap-4">
                <Text variant="caption">{t(($) => $.mobile.resident.resolvedAt)}</Text>
                <Text className="shrink text-right font-semibold">
                  {formatDateTime(incident.data_godzina_rozwiazania, locale, DEPLOYMENT_TIMEZONE)}
                </Text>
              </View>
            )}
            <Text className="text-muted" variant="caption">
              {incident.sprawdzenie_incydentu
                ? t(($) => $.mobile.resident.verified)
                : t(($) => $.mobile.resident.awaitingVerification)}
            </Text>
          </View>
        </Card>
      </Pressable>
    </Link>
  );
}
