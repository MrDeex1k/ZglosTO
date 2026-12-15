import { Button, Host, HStack, Image, Menu, Spacer, Text } from '@expo/ui/swift-ui';
import {
  accessibilityLabel,
  accessibilityValue,
  disabled as disabledModifier,
  font,
  foregroundStyle,
  frame,
  lineLimit,
  padding,
} from '@expo/ui/swift-ui/modifiers';

import { View } from '@/components/ui/native';
import { mobileTokens } from '@/theme/tokens';

const { colors } = mobileTokens;

export interface NativeChoiceProps<T extends string> {
  disabled?: boolean;
  label: string;
  onSelect: (value: T) => void;
  options: readonly { label: string; value: T }[];
  selected: T;
}

/**
 * Bordered form field that opens a system menu. Menu rows grow with Dynamic Type instead of
 * compressing labels into segments. The field chrome is drawn in React Native so it matches
 * the text inputs around it.
 */
export function NativeChoice<T extends string>({
  disabled = false,
  label,
  onSelect,
  options,
  selected,
}: NativeChoiceProps<T>) {
  const selectedLabel = options.find((option) => option.value === selected)?.label ?? '';

  return (
    <View
      className={`w-full overflow-hidden rounded-xl border border-border bg-surface${disabled ? ' opacity-50' : ''}`}
      testID="native-choice"
    >
      <Host colorScheme="light" matchContents={{ vertical: true }} style={{ width: '100%' }}>
        <Menu
          label={
            <HStack
              alignment="center"
              modifiers={[
                frame({ maxWidth: Infinity, minHeight: 46 }),
                padding({ horizontal: 16 }),
              ]}
              spacing={8}
            >
              <Text
                modifiers={[font({ size: 16 }), foregroundStyle(colors.foreground), lineLimit(1)]}
              >
                {selectedLabel}
              </Text>
              <Spacer />
              <Image color={colors.muted} size={14} systemName="chevron.up.chevron.down" />
            </HStack>
          }
          modifiers={[
            disabledModifier(disabled),
            accessibilityLabel(label),
            accessibilityValue(selectedLabel),
          ]}
        >
          {options.map((option) => (
            <Button
              key={option.value}
              label={option.label}
              onPress={() => {
                if (option.value !== selected) onSelect(option.value);
              }}
              {...(option.value === selected ? { systemImage: 'checkmark' as const } : {})}
            />
          ))}
        </Menu>
      </Host>
    </View>
  );
}
