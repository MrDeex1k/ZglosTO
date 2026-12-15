/** Street palette shared with the web app: asphalt ink, kerb lines, municipal sign colours. */
export const mobileTokens = {
  colors: {
    background: '#e6eaee',
    border: '#c9d1d9',
    danger: '#c8102e',
    foreground: '#14202e',
    muted: '#55606e',
    primary: '#0057b8',
    secondary: '#14202e',
    success: '#1f7a4d',
    surface: '#fbfcfd',
    warning: '#e8a200',
    warningForeground: '#5c3f00',
  },
  fonts: {
    display: 'Archivo_800ExtraBold',
    displayBold: 'Archivo_700Bold',
    text: 'AtkinsonHyperlegibleNext_400Regular',
    textMedium: 'AtkinsonHyperlegibleNext_500Medium',
    textBold: 'AtkinsonHyperlegibleNext_700Bold',
  },
  radius: { card: 20, control: 12 },
  spacing: { page: 24, section: 28 },
} as const;
