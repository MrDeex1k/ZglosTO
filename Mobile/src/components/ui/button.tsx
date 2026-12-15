import { Pressable, View } from '@/components/ui/native';
import { forwardRef, type ComponentProps, type ReactNode } from 'react';

import { cn } from '@/lib/cn';

import { Text } from './text';

type PressableProps = ComponentProps<typeof Pressable>;

export interface ButtonProps extends Omit<PressableProps, 'children'> {
  children: ReactNode;
  className?: string;
  /** Leading glyph, drawn before the label in the label's colour. */
  icon?: ReactNode;
  /** Glyph pinned to the trailing edge that hints at what the press does. */
  trailingIcon?: ReactNode;
  variant?: 'primary' | 'secondary' | 'subtle';
  size?: 'default' | 'large';
}

const containerClasses: Record<NonNullable<ButtonProps['variant']>, string> = {
  primary: 'bg-primary active:opacity-85',
  secondary: 'border border-border bg-surface active:bg-canvas',
  subtle: 'bg-transparent active:bg-surface',
};

const labelClasses: Record<NonNullable<ButtonProps['variant']>, string> = {
  primary: 'text-white',
  secondary: 'text-ink',
  subtle: 'text-muted',
};

export const Button = forwardRef<View, ButtonProps>(function Button(
  {
    accessibilityRole = 'button',
    accessibilityState,
    children,
    className,
    disabled,
    icon,
    size = 'default',
    trailingIcon,
    variant = 'primary',
    ...props
  },
  ref,
) {
  return (
    <Pressable
      ref={ref}
      accessibilityRole={accessibilityRole}
      accessibilityState={{ ...accessibilityState, disabled: disabled === true }}
      className={cn(
        'flex-row items-center justify-center gap-2 rounded-xl px-5',
        size === 'large' ? 'min-h-16 py-4' : 'min-h-14 py-3',
        trailingIcon !== undefined && 'px-12',
        containerClasses[variant],
        disabled && 'opacity-50',
        className,
      )}
      disabled={disabled}
      {...props}
    >
      {icon}
      <Text
        className={cn(
          'text-center font-bold',
          size === 'large' && 'text-lg',
          labelClasses[variant],
        )}
      >
        {children}
      </Text>
      {trailingIcon === undefined ? null : (
        <View className="absolute right-5" pointerEvents="none">
          {trailingIcon}
        </View>
      )}
    </Pressable>
  );
});
