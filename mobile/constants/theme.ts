/**
 * The app's design tokens, kept in step with the web UI (ui/src/index.css):
 * warm paper, ink and one ochre accent. Ochre marks playback, progress,
 * switches and the primary action; everything else stays in paper and ink.
 *
 * Components use only the semantic colors (background, card, mutedForeground,
 * ...), never the palette, so a redesign changes values here, not screens.
 */

export const palette = {
    paper50: '#fffdf8',
    paper100: '#f6f2ea',
    paper200: '#efe9df',
    paper300: '#ece5d8',
    paper400: '#e5ded2',
    paper500: '#d3cabb',
    ink500: '#8a8174',
    ink600: '#5e574d',
    ink700: '#463f36',
    ink900: '#1f1b16',
    night50: '#f3eee4',
    night500: '#a9a192',
    night600: '#453e35',
    night700: '#3a342d',
    night800: '#26221d',
    night900: '#1b1814',
    night950: '#12100d',
    ochre100: '#f3e7cc',
    ochre300: '#d2a54e',
    ochre500: '#a47a2c',
    ochre600: '#8f6620',
    red400: '#f87171',
    red800: '#991b1b',
    green400: '#4ade80',
    green800: '#166534',
} as const;

export type ThemeColors = {
    background: string;
    foreground: string;
    card: string;
    popover: string;
    primary: string;
    primaryForeground: string;
    /** Translucent primary for tinted backgrounds (badges, the casting pill). */
    primarySoft: string;
    secondary: string;
    muted: string;
    mutedForeground: string;
    /** Even quieter text: meta lines, placeholders. */
    subtleForeground: string;
    /** Subtle wash for pressed items. */
    accent: string;
    destructive: string;
    destructiveForeground: string;
    destructiveSoft: string;
    success: string;
    successSoft: string;
    border: string;
    /** Controls (buttons, fields) get a stronger edge than cards. */
    input: string;
    field: string;
    ring: string;
    /** Dims the screen behind sheets and dialogs. */
    scrim: string;
    tabBar: string;
};

const light: ThemeColors = {
    background: palette.paper100,
    foreground: palette.ink900,
    card: palette.paper50,
    popover: palette.paper50,
    primary: palette.ochre600,
    primaryForeground: palette.paper50,
    primarySoft: 'rgba(143, 102, 32, 0.12)',
    secondary: palette.paper200,
    muted: palette.paper200,
    mutedForeground: palette.ink600,
    subtleForeground: palette.ink500,
    accent: palette.paper300,
    destructive: palette.red800,
    destructiveForeground: palette.paper50,
    destructiveSoft: 'rgba(153, 27, 27, 0.08)',
    success: palette.green800,
    successSoft: 'rgba(22, 101, 52, 0.1)',
    border: palette.paper400,
    input: palette.paper500,
    field: palette.paper50,
    ring: palette.ochre500,
    scrim: 'rgba(31, 27, 22, 0.4)',
    tabBar: palette.paper50,
};

const dark: ThemeColors = {
    background: palette.night950,
    foreground: palette.night50,
    card: palette.night900,
    popover: palette.night800,
    primary: palette.ochre300,
    primaryForeground: palette.night950,
    primarySoft: 'rgba(210, 165, 78, 0.14)',
    secondary: palette.night800,
    muted: palette.night800,
    mutedForeground: palette.night500,
    subtleForeground: palette.night600,
    accent: palette.night700,
    destructive: palette.red400,
    destructiveForeground: palette.night950,
    destructiveSoft: 'rgba(248, 113, 113, 0.12)',
    success: palette.green400,
    successSoft: 'rgba(74, 222, 128, 0.1)',
    border: palette.night700,
    input: palette.night700,
    field: palette.night800,
    ring: palette.ochre300,
    scrim: 'rgba(0, 0, 0, 0.6)',
    tabBar: palette.night900,
};

export const themeColors = { light, dark };

/** sm 6 · md 8 (small items) · lg 10 (buttons, fields) · xl 14 (cards). */
export const radius = {
    sm: 6,
    md: 8,
    lg: 10,
    xl: 14,
    xxl: 20,
    full: 999,
} as const;

/** Geist for the interface, Source Serif 4 for page and section headings. */
export const fonts = {
    regular: 'Geist_400Regular',
    medium: 'Geist_500Medium',
    semibold: 'Geist_600SemiBold',
    bold: 'Geist_700Bold',
    heading: 'SourceSerif4_600SemiBold',
    mono: 'SpaceMono',
} as const;

/** Height of buttons and fields: the web's 40 px, raised to a comfortable touch target. */
export const CONTROL_HEIGHT = 44;

/** Horizontal padding of every screen. */
export const SCREEN_PADDING = 18;

export type ColorSchemeName = 'light' | 'dark';

export type Theme = {
    scheme: ColorSchemeName;
    colors: ThemeColors;
};
