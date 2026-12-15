import { Text as NativeText } from '@/components/ui/native';
import { forwardRef, type ComponentProps } from 'react';

import { cn } from '@/lib/cn';
import { faceForClassName, type TextFace, useFontsReady } from '@/theme/fonts';
import { mobileTokens } from '@/theme/tokens';

type NativeTextProps = ComponentProps<typeof NativeText>;

export interface TextProps extends NativeTextProps {
  className?: string;
  variant?: 'body' | 'caption' | 'heading' | 'title';
}

const variantClasses: Record<NonNullable<TextProps['variant']>, string> = {
  body: 'text-base leading-[1.5] text-ink',
  caption: 'text-sm leading-[1.43] text-muted',
  heading: 'text-xl font-bold leading-[1.4] text-ink',
  title: 'text-4xl font-extrabold leading-[1.1] tracking-tight text-ink',
};

const variantFaces: Record<NonNullable<TextProps['variant']>, TextFace> = {
  body: 'text',
  caption: 'text',
  heading: 'displayBold',
  title: 'display',
};

export const Text = forwardRef<NativeText, TextProps>(function Text(
  { className, selectable = true, style, variant = 'body', ...props },
  ref,
) {
  const fontsReady = useFontsReady();
  const face = faceForClassName(className, variantFaces[variant]);

  return (
    <NativeText
      ref={ref}
      className={cn(variantClasses[variant], className)}
      selectable={selectable}
      style={
        fontsReady ? [{ fontFamily: mobileTokens.fonts[face], fontWeight: 'normal' }, style] : style
      }
      {...props}
    />
  );
});
