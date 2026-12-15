import {
  DropdownMenu,
  Host,
  Row,
  SelectableDropdownMenuItem,
  Text,
} from '@expo/ui/jetpack-compose';
import {
  alpha,
  clickable,
  fillMaxWidth,
  padding,
  semantics,
  weight,
} from '@expo/ui/jetpack-compose/modifiers';
import { useState } from 'react';

import { View } from '@/components/ui/native';

import type { NativeChoiceProps } from '@/components/ui/native-choice';
import { useMobileTheme } from '@/theme/theme-provider';
import { mobileTokens } from '@/theme/tokens';

const { colors } = mobileTokens;

/**
 * Bordered form field that opens a Material 3 dropdown menu. The shared `Picker` renders a
 * filled read-only text field on Android, which does not match the rest of the form.
 */
export function NativeChoice<T extends string>({
  disabled = false,
  label,
  onSelect,
  options,
  selected,
}: NativeChoiceProps<T>) {
  const theme = useMobileTheme();
  const [expanded, setExpanded] = useState(false);
  const selectedLabel = options.find((option) => option.value === selected)?.label ?? '';

  return (
    // The field chrome is drawn here: Compose `border` has no shape, so its corners would be cut.
    <View className="w-full overflow-hidden rounded-xl border border-border bg-surface">
      <Host matchContents={{ vertical: true }} style={{ width: '100%' }}>
        <DropdownMenu
          color={colors.surface}
          expanded={expanded}
          onDismissRequest={() => setExpanded(false)}
        >
          <DropdownMenu.Trigger>
            <Row
              modifiers={[
                fillMaxWidth(),
                ...(disabled ? [alpha(0.5)] : [clickable(() => setExpanded(true))]),
                semantics({ contentDescription: `${label}: ${selectedLabel}` }),
                padding(16, 11, 16, 11),
              ]}
              verticalAlignment="center"
            >
              <Text color={colors.foreground} modifiers={[weight(1)]} style={{ fontSize: 16 }}>
                {selectedLabel}
              </Text>
              <Text color={colors.muted} style={{ fontSize: 16 }}>
                ▾
              </Text>
            </Row>
          </DropdownMenu.Trigger>
          <DropdownMenu.Items>
            {options.map((option) => (
              <SelectableDropdownMenuItem
                key={option.value}
                colors={{
                  containerColor: colors.surface,
                  selectedContainerColor: colors.background,
                  selectedTextColor: theme.primary,
                  textColor: colors.foreground,
                }}
                onClick={() => {
                  setExpanded(false);
                  if (option.value !== selected) onSelect(option.value);
                }}
                selected={option.value === selected}
              >
                <SelectableDropdownMenuItem.Text>
                  <Text>{option.label}</Text>
                </SelectableDropdownMenuItem.Text>
              </SelectableDropdownMenuItem>
            ))}
          </DropdownMenu.Items>
        </DropdownMenu>
      </Host>
    </View>
  );
}
