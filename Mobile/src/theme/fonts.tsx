import { Archivo_700Bold } from '@expo-google-fonts/archivo/700Bold';
import { Archivo_800ExtraBold } from '@expo-google-fonts/archivo/800ExtraBold';
import { AtkinsonHyperlegibleNext_400Regular } from '@expo-google-fonts/atkinson-hyperlegible-next/400Regular';
import { AtkinsonHyperlegibleNext_500Medium } from '@expo-google-fonts/atkinson-hyperlegible-next/500Medium';
import { AtkinsonHyperlegibleNext_700Bold } from '@expo-google-fonts/atkinson-hyperlegible-next/700Bold';
import { useFonts } from 'expo-font';
import { createContext, type PropsWithChildren, use } from 'react';

import { mobileTokens } from './tokens';

const FontsReadyContext = createContext(false);

const FONT_ASSETS = {
  [mobileTokens.fonts.display]: Archivo_800ExtraBold,
  [mobileTokens.fonts.displayBold]: Archivo_700Bold,
  [mobileTokens.fonts.text]: AtkinsonHyperlegibleNext_400Regular,
  [mobileTokens.fonts.textMedium]: AtkinsonHyperlegibleNext_500Medium,
  [mobileTokens.fonts.textBold]: AtkinsonHyperlegibleNext_700Bold,
};

/**
 * Loads the display and text faces once at the root. Children render straight away in the system
 * font and switch to the custom faces once they load; a failed load keeps the system font instead
 * of naming a family the OS does not know.
 */
export function AppFontsProvider({ children }: PropsWithChildren) {
  const [loaded] = useFonts(FONT_ASSETS);
  return <FontsReadyContext value={loaded}>{children}</FontsReadyContext>;
}

export function useFontsReady(): boolean {
  return use(FontsReadyContext);
}

export type TextFace = 'display' | 'displayBold' | 'text' | 'textMedium' | 'textBold';

const BOLD_CLASS = /(?:^|\s)font-(?:bold|semibold|extrabold|black)(?:\s|$)/;
const MEDIUM_CLASS = /(?:^|\s)font-medium(?:\s|$)/;

/** Custom faces carry their own weight, so the weight utility picks a file instead of synthesis. */
export function faceForClassName(className: string | undefined, fallback: TextFace): TextFace {
  if (fallback === 'display' || fallback === 'displayBold') return fallback;
  if (className !== undefined && BOLD_CLASS.test(className)) return 'textBold';
  if (className !== undefined && MEDIUM_CLASS.test(className)) return 'textMedium';
  return fallback;
}
