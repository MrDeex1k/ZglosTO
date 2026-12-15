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

/**
 * Material 3 text button with a dropdown menu. The shared `Picker` renders a full-width
 * read-only text field on Android, which does not fit next to the screen title.
 */
export function LanguageMenu<T extends string>({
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
      <DropdownMenu expanded={expanded} onDismissRequest={() => setExpanded(false)}>
        <DropdownMenu.Trigger>
          <TextButton
            colors={{ contentColor: theme.primary }}
            modifiers={[semantics({ contentDescription: `${label}: ${selectedLabel}` })]}
            onClick={() => setExpanded(true)}
          >
            <Text color={theme.primary} style={{ fontWeight: '600' }}>
              {`${selectedLabel} ▾`}
            </Text>
          </TextButton>
        </DropdownMenu.Trigger>
        <DropdownMenu.Items>
          {options.map((option) => (
            <SelectableDropdownMenuItem
              key={option.value}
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
