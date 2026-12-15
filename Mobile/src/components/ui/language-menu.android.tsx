import {
  DropdownMenu,
  Host,
  SelectableDropdownMenuItem,
  Text,
  TextButton,
} from '@expo/ui/jetpack-compose';
import { semantics } from '@expo/ui/jetpack-compose/modifiers';
import { useState } from 'react';

import type { LanguageMenuProps } from '@/components/ui/language-menu';
import { useMobileTheme } from '@/theme/theme-provider';
import { mobileTokens } from '@/theme/tokens';

const { colors } = mobileTokens;

/**
 * Material 3 text button with a dropdown menu. The shared `Picker` renders a full-width
 * read-only text field on Android, which does not fit next to the screen title.
 */
export function LanguageMenu<T extends string>({
  disabled = false,
  label,
  onSelect,
  options,
  selected,
}: LanguageMenuProps<T>) {
  const theme = useMobileTheme();
  const [expanded, setExpanded] = useState(false);
  const selectedLabel = options.find((option) => option.value === selected)?.label ?? '';

  return (
    <Host matchContents style={{ minHeight: 48 }}>
      <DropdownMenu
        color={colors.surface}
        expanded={expanded}
        onDismissRequest={() => setExpanded(false)}
      >
        <DropdownMenu.Trigger>
          <TextButton
            colors={{ contentColor: theme.primary }}
            enabled={!disabled}
            modifiers={[semantics({ contentDescription: label })]}
            onClick={() => setExpanded(true)}
          >
            <Text color={disabled ? colors.muted : theme.primary} style={{ fontWeight: '600' }}>
              {`${selectedLabel} ▾`}
            </Text>
          </TextButton>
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
  );
}
