import { View } from '@/components/ui/native';
import type { IncidentStatusCode } from '@zglosto/contracts';
import { useEffect } from 'react';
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

export function useIncidentStatusLabel(): (status: IncidentStatusCode) => string {
  const { t } = useTranslation();
  return (status) =>
    status === 'reported'
      ? t(($) => $.incidents.status.reported)
      : status === 'in_progress'
        ? t(($) => $.incidents.status.inProgress)
        : t(($) => $.incidents.status.resolved);
}

/** Compact row variant: three short segments and the stage name. */
export function StatusTrackMini({ status }: { status: IncidentStatusCode }) {
  const label = useIncidentStatusLabel();
  const current = STAGES.indexOf(status);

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
      <Text className={cn('text-sm font-bold', STAGE_TEXT[status])}>{label(status)}</Text>
    </View>
  );
}

/** Three-stop progress line for the details screens; the fill eases in unless motion is reduced. */
export function StatusTrack({ status }: { status: IncidentStatusCode }) {
  const { t } = useTranslation();
  const label = useIncidentStatusLabel();
  const reduceMotion = useReducedMotionPreference();
  const current = STAGES.indexOf(status);
  const target = current / (STAGES.length - 1);
  const progress = useSharedValue(reduceMotion ? target : 0);

  useEffect(() => {
    progress.value = reduceMotion
      ? target
      : withTiming(target, { duration: 600, easing: Easing.bezier(0.25, 1, 0.5, 1) });
  }, [progress, reduceMotion, target]);

  const fillStyle = useAnimatedStyle(() => ({ width: `${progress.value * 100}%` }));

  return (
    <View
      accessibilityLabel={`${t(($) => $.incidents.track.label)}: ${label(status)}`}
      accessibilityRole="progressbar"
      accessible
      className="gap-3"
    >
      <View className="mx-2 h-1 justify-center rounded-full bg-border">
        <Animated.View
          style={[
            {
              backgroundColor: STAGE_COLOR[status],
              borderRadius: 999,
              height: 4,
              left: 0,
              position: 'absolute',
            },
            fillStyle,
          ]}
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
            style={{ left: `${(index / (STAGES.length - 1)) * 100}%`, marginLeft: -7 }}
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
            {label(stage)}
          </Text>
        ))}
      </View>
    </View>
  );
}
