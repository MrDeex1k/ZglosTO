import { View } from '@/components/ui/native';
import type { IncidentStatusCode } from '@zglosto/contracts';
import type { TFunction } from 'i18next';
import { useEffect } from 'react';
import type { ViewStyle } from 'react-native';
import { useTranslation } from 'react-i18next';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { useReducedMotionPreference } from '@/accessibility/use-reduced-motion';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/cn';
import { mobileTokens } from '@/theme/tokens';

const STAGES: readonly IncidentStatusCode[] = ['reported', 'in_progress', 'resolved'];

const STAGE_FILL: Record<IncidentStatusCode, string> = {
  reported: 'bg-primary',
  in_progress: 'bg-warning',
  resolved: 'bg-success',
};

const STAGE_TEXT: Record<IncidentStatusCode, string> = {
  reported: 'text-primary',
  in_progress: 'text-warning-foreground',
  resolved: 'text-success',
};

const STAGE_COLOR: Record<IncidentStatusCode, string> = {
  reported: mobileTokens.colors.primary,
  in_progress: mobileTokens.colors.warning,
  resolved: mobileTokens.colors.success,
};

/** Pure status label, so list rows can share one `t` instead of subscribing per component. */
export function formatIncidentStatusLabel(t: TFunction, status: IncidentStatusCode): string {
  return status === 'reported'
    ? t(($) => $.incidents.status.reported)
    : status === 'in_progress'
      ? t(($) => $.incidents.status.inProgress)
      : t(($) => $.incidents.status.resolved);
}

function stageIndex(status: IncidentStatusCode): number {
  return Math.max(0, STAGES.indexOf(status));
}

const FILL_STATIC_STYLE: ViewStyle = {
  borderRadius: 999,
  height: 4,
  left: 0,
  position: 'absolute',
  transformOrigin: 'left',
  width: '100%',
};

const DOT_STYLES: readonly ViewStyle[] = STAGES.map((_, index) => ({
  left: `${(index / (STAGES.length - 1)) * 100}%`,
  marginLeft: -7,
}));

/**
 * Compact row variant: three short segments and the stage name. Lists pass `label` so each row
 * does not subscribe to translations again.
 */
export function StatusTrackMini({ label, status }: { label?: string; status: IncidentStatusCode }) {
  return label === undefined ? (
    <TranslatedStatusTrackMini status={status} />
  ) : (
    <StatusTrackMiniView label={label} status={status} />
  );
}

function TranslatedStatusTrackMini({ status }: { status: IncidentStatusCode }) {
  const { t } = useTranslation();
  return <StatusTrackMiniView label={formatIncidentStatusLabel(t, status)} status={status} />;
}

function StatusTrackMiniView({ label, status }: { label: string; status: IncidentStatusCode }) {
  const current = stageIndex(status);

  return (
    <View className="flex-row items-center gap-2">
      <View accessibilityElementsHidden className="flex-row gap-0.5" importantForAccessibility="no">
        {STAGES.map((stage, index) => (
          <View
            key={stage}
            className={cn(
              'h-1.5 w-4 rounded-full',
              index <= current ? STAGE_FILL[status] : 'bg-border',
            )}
          />
        ))}
      </View>
      <Text className={cn('text-sm font-bold', STAGE_TEXT[status])}>{label}</Text>
    </View>
  );
}

/** Three-stop progress line for the details screens; the fill eases in unless motion is reduced. */
export function StatusTrack({ status }: { status: IncidentStatusCode }) {
  const { t } = useTranslation();
  const reduceMotion = useReducedMotionPreference();
  const current = stageIndex(status);
  const statusLabel = formatIncidentStatusLabel(t, status);
  const target = current / (STAGES.length - 1);
  const progress = useSharedValue(reduceMotion ? target : 0);

  useEffect(() => {
    progress.set(
      reduceMotion
        ? target
        : withTiming(target, { duration: 600, easing: Easing.bezier(0.25, 1, 0.5, 1) }),
    );
  }, [progress, reduceMotion, target]);

  // scaleX stays on the compositor; animating width would re-run layout every frame.
  const fillStyle = useAnimatedStyle(() => ({ transform: [{ scaleX: progress.value }] }));

  return (
    <View
      accessibilityLabel={`${t(($) => $.incidents.track.label)}: ${statusLabel}`}
      accessibilityRole="progressbar"
      accessibilityValue={{ max: STAGES.length - 1, min: 0, now: current, text: statusLabel }}
      accessible
      className="gap-3"
    >
      <View className="mx-2 h-3.5 justify-center">
        <View className="h-1 w-full rounded-full bg-border" />
        <Animated.View
          style={[FILL_STATIC_STYLE, { backgroundColor: STAGE_COLOR[status] }, fillStyle]}
        />
        {STAGES.map((stage, index) => (
          <View
            key={stage}
            className={cn(
              'absolute size-3.5 rounded-full border-2',
              index <= current
                ? cn('border-surface', STAGE_FILL[status])
                : 'border-border bg-surface',
            )}
            style={DOT_STYLES[index]}
          />
        ))}
      </View>
      <View className="flex-row justify-between">
        {STAGES.map((stage, index) => (
          <Text
            key={stage}
            className={cn(
              'flex-1 text-xs',
              index === 1 && 'text-center',
              index === 2 && 'text-right',
              index === current
                ? cn('font-bold', STAGE_TEXT[status])
                : index < current
                  ? 'text-ink'
                  : 'text-muted',
            )}
          >
            {formatIncidentStatusLabel(t, stage)}
          </Text>
        ))}
      </View>
    </View>
  );
}
