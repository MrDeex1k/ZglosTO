import { TextInput } from '@/components/ui/native';
import { forwardRef, type ComponentProps } from 'react';
import type { TextStyle } from 'react-native';

import { cn } from '@/lib/cn';
import { useFontsReady } from '@/theme/fonts';
import { mobileTokens } from '@/theme/tokens';

export interface InputProps extends ComponentProps<typeof TextInput> {
  className?: string;
}

/** Typed text uses the same face as <Text>, once the custom fonts have loaded. */
const INPUT_FONT_STYLE: TextStyle = { fontFamily: mobileTokens.fonts.text, fontWeight: 'normal' };

export const Input = forwardRef<TextInput, InputProps>(function Input(
  {
    accessibilityState,
    className,
    editable = true,
    placeholderTextColor = mobileTokens.colors.muted,
    style,
    ...props
  },
  ref,
) {
  const fontsReady = useFontsReady();
  return (
    <TextInput
      ref={ref}
      accessibilityState={{ ...accessibilityState, disabled: editable === false }}
      // Android replaces `px-*` and `py-*` (logical padding) with its theme default.
      className={cn(
        'min-h-12 rounded-xl border border-border bg-surface pt-3 pr-4 pb-3 pl-4 text-base leading-[1.5] text-ink',
        className,
      )}
      editable={editable}
      placeholderTextColor={placeholderTextColor}
      style={fontsReady ? (style ? [INPUT_FONT_STYLE, style] : INPUT_FONT_STYLE) : style}
      {...props}
    />
  );
});
