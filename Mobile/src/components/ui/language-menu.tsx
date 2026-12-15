import { Host, Picker } from '@expo/ui';

import { useMobileTheme } from '@/theme/theme-provider';

export interface LanguageMenuProps<T extends string> {
  disabled?: boolean;
  label: string;
  onSelect: (value: T) => void;
  options: readonly { label: string; value: T }[];
  selected: T;
}

/** Compact system menu that shows the current language and sizes to its label. */
export function LanguageMenu<T extends string>({
  disabled = false,
  label,
  onSelect,
  options,
  selected,
}: LanguageMenuProps<T>) {
  const theme = useMobileTheme();
  return (
    <Host
      accessibilityLabel={label}
      colorScheme="light"
      matchContents
      seedColor={theme.primary}
      style={{ minHeight: 44 }}
    >
      <Picker<T>
        accessibilityLabel={label}
        appearance="menu"
        enabled={!disabled}
        onValueChange={onSelect}
        selectedValue={selected}
        testID="language-menu"
      >
        {options.map((option) => (
          <Picker.Item key={option.value} label={option.label} value={option.value} />
        ))}
      </Picker>
    </Host>
  );
}
