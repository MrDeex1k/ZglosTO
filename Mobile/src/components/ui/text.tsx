import { Text as NativeText } from '@/components/ui/native';
import { forwardRef, type ComponentProps } from 'react';
import type { TextStyle } from 'react-native';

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

/** Allocated once so list rows do not build a style object and array on every render. */
const FACE_STYLES: Record<TextFace, TextStyle> = {
  display: { fontFamily: mobileTokens.fonts.display, fontWeight: 'normal' },
  displayBold: { fontFamily: mobileTokens.fonts.displayBold, fontWeight: 'normal' },
  text: { fontFamily: mobileTokens.fonts.text, fontWeight: 'normal' },
  textMedium: { fontFamily: mobileTokens.fonts.textMedium, fontWeight: 'normal' },
  textBold: { fontFamily: mobileTokens.fonts.textBold, fontWeight: 'normal' },
};

export const Text = forwardRef<NativeText, TextProps>(function Text(
  { className, selectable = true, style, variant = 'body', ...props },
  ref,
) {
  const fontsReady = useFontsReady();
  const mergedClassName = cn(variantClasses[variant], className);
  // Read the merged classes so an overriding weight ("font-bold font-normal") picks the right face.
  const face = faceForClassName(mergedClassName, variantFaces[variant]);
  const faceStyle = FACE_STYLES[face];

  return (
    <NativeText
      ref={ref}
      className={mergedClassName}
      selectable={selectable}
      style={fontsReady ? (style ? [faceStyle, style] : faceStyle) : style}
      {...props}
    />
  );
});
