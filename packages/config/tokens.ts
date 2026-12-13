// ─────────────────────────────────────────────────────────────────────────────
// Manifest design tokens (FEAT-026). Source of truth for colour, type, spacing,
// radius, elevation and motion. DESIGN.md describes the intent behind them.
// No imports: COMP-08 depends on nothing.
// ─────────────────────────────────────────────────────────────────────────────

export type Palette = {
  bg: string;
  surface: string;
  surfaceRaised: string;
  border: string;
  borderStrong: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  accent: string;
  accentText: string;
  onAccent: string;
  danger: string;
  dangerFill: string;
  onDanger: string;
  success: string;
  focus: string;
  scrim: string;
};

/** UI palettes. The app ships dark; light serves light surfaces and the web. */
export const palette: { dark: Palette; light: Palette } = {
  dark: {
    bg: '#14110F',
    surface: '#1C1815',
    surfaceRaised: '#26211C',
    border: '#332C25',
    borderStrong: '#4A4136',
    text: '#F2EDE3',
    textSecondary: '#C4BBA9',
    // DESIGN.md's #8A8275 measures 4.20:1 on surfaceRaised; lifted to pass 4.5:1.
    textMuted: '#9C9386',
    accent: '#D4A24C',
    accentText: '#D4A24C',
    onAccent: '#14110F',
    danger: '#E08263',
    dangerFill: '#9E3F27',
    onDanger: '#F2EDE3',
    success: '#A8C29F',
    focus: '#D4A24C',
    scrim: 'rgba(13,11,9,0.72)',
  },
  light: {
    bg: '#F6F1E7',
    surface: '#FBF8F2',
    surfaceRaised: '#FFFFFF',
    border: '#DDD3C1',
    borderStrong: '#C5B89F',
    text: '#14110F',
    textSecondary: '#4A4238',
    textMuted: '#6B6256',
    accent: '#D4A24C',
    // Gold is too light for text on paper; text uses a deeper gold.
    accentText: '#8A6420',
    onAccent: '#14110F',
    danger: '#A8432A',
    dangerFill: '#A8432A',
    onDanger: '#FFFFFF',
    success: '#4E6B45',
    focus: '#8A6420',
    scrim: 'rgba(20,17,15,0.45)',
  },
};

/** Fixed brand colours that do not change with the palette. */
export const brand = {
  gold: '#D4A24C',
  goldPressed: '#A8803B',
  oxblood: '#7A2E26',
  ember: '#C75A3A',
  sage: '#7A9472',
  plum: '#6B4E7C',
  pageSurface: '#FAFAF8',
} as const;

export type PaperToneName = 'cream' | 'sepia' | 'paper' | 'night' | 'truedark';
export type PaperTone = { bg: string; text: string; textMuted: string; rule: string; accent: string; label: string };

/** Reader paper tones (reader only). */
export const paperTones: Record<PaperToneName, PaperTone> = {
  cream: { bg: '#F8F1E0', text: '#1A1410', textMuted: '#5E554A', rule: '#D9C9A8', accent: '#8A6420', label: 'Cream' },
  sepia: { bg: '#EDE2CD', text: '#3D2E1F', textMuted: '#5E554A', rule: '#C5A472', accent: '#7A561A', label: 'Sepia' },
  paper: { bg: '#E8E0D0', text: '#14110F', textMuted: '#5E554A', rule: '#B8A88E', accent: '#7A561A', label: 'Paper' },
  night: { bg: '#262320', text: '#D9D2C2', textMuted: '#9C9384', rule: '#5C5648', accent: '#D4A24C', label: 'Night' },
  truedark: { bg: '#0D0B09', text: '#D9D2C2', textMuted: '#8A8275', rule: '#3D352C', accent: '#D4A24C', label: 'True Dark' },
};

export type ContentStateName = 'private' | 'draft' | 'scheduled' | 'public';

/** Content state pills. `bg` is translucent and sits on the dark surface. */
export const contentStateColors: Record<ContentStateName, { bg: string; text: string; label: string }> = {
  private: { bg: 'rgba(138,130,117,0.14)', text: '#A89F8E', label: 'Private' },
  draft: { bg: 'rgba(122,148,114,0.14)', text: '#A8C29F', label: 'Draft' },
  scheduled: { bg: 'rgba(212,162,76,0.14)', text: '#D4A24C', label: 'Scheduled' },
  public: { bg: 'rgba(199,90,58,0.16)', text: '#E08263', label: 'Public' },
};

// ── Type ─────────────────────────────────────────────────────────────────────

/** Native font family names, as registered by the app's font loader. */
export const fonts = {
  display: 'Fraunces_500Medium',
  displayItalic: 'Fraunces_400Regular_Italic',
  serif: 'SourceSerif4_400Regular',
  serifItalic: 'SourceSerif4_400Regular_Italic',
  serifBold: 'SourceSerif4_600SemiBold',
  // Soft UI type (DESIGN.md): Figtree and DM Mono.
  sans: 'Figtree_400Regular',
  sansMedium: 'Figtree_500Medium',
  sansSemiBold: 'Figtree_600SemiBold',
  mono: 'DMMono_500Medium',
  // The magazine typography preset keeps Geist so published documents look unchanged.
  magazine: 'Geist_400Regular',
  magazineSemiBold: 'Geist_600SemiBold',
} as const;

export type TypeStyle = { fontFamily: string; fontSize: number; lineHeight: number; letterSpacing: number };
export type TypeRole = 'display' | 'title' | 'heading' | 'body' | 'caption';
export type TypographyPresetName = 'novel' | 'journal' | 'magazine';

const t = (fontFamily: string, fontSize: number, ratio: number, letterSpacing = 0): TypeStyle => ({
  fontFamily,
  fontSize,
  lineHeight: Math.round(fontSize * ratio * 100) / 100,
  letterSpacing,
});

/** Reader type scale per typography preset. Body line height is 1.75 (DESIGN.md). */
export const typeScale: Record<TypographyPresetName, Record<TypeRole, TypeStyle>> = {
  novel: {
    display: t(fonts.display, 34, 1.18, -0.4),
    title: t(fonts.display, 26, 1.23, -0.2),
    heading: t(fonts.serifBold, 20, 1.4),
    body: t(fonts.serif, 18, 1.75),
    caption: t(fonts.sans, 13, 1.5, 0.1),
  },
  journal: {
    display: t(fonts.displayItalic, 34, 1.18, -0.3),
    title: t(fonts.displayItalic, 26, 1.23),
    heading: t(fonts.display, 20, 1.4),
    body: t(fonts.displayItalic, 17, 1.75, 0.1),
    caption: t(fonts.sans, 13, 1.5, 0.1),
  },
  magazine: {
    display: t(fonts.display, 36, 1.12, -0.6),
    title: t(fonts.magazineSemiBold, 26, 1.23, -0.3),
    heading: t(fonts.magazineSemiBold, 19, 1.4, -0.1),
    body: t(fonts.magazine, 17, 1.75),
    caption: t(fonts.mono, 12, 1.5, 0.6),
  },
};

/** App chrome type. UI line height is 1.55 (DESIGN.md) for body copy. */
export const uiType = {
  hero: t(fonts.display, 40, 1.1, -0.8),
  display: t(fonts.display, 30, 1.18, -0.4),
  title: t(fonts.display, 22, 1.27, -0.2),
  heading: t(fonts.sansSemiBold, 17, 1.41),
  body: t(fonts.sans, 15, 1.55),
  bodyMedium: t(fonts.sansMedium, 15, 1.55),
  label: t(fonts.sansMedium, 13, 1.38, 0.1),
  caption: t(fonts.sans, 12, 1.42, 0.1),
  kicker: t(fonts.mono, 11, 1.45, 1.2),
} as const;

// ── Layout ───────────────────────────────────────────────────────────────────

/** 4 px base spacing scale. Index into it: space[4] === 16. */
export const space = [0, 4, 8, 12, 16, 20, 24, 32, 40, 48, 64] as const;

export const radius = { sm: 6, md: 10, lg: 14, xl: 20, pill: 999 } as const;

/** Minimum touch target (DESIGN.md Accessibility). */
export const touchTarget = 44;

export const elevation = {
  none: { shadowColor: '#000000', shadowOpacity: 0, shadowRadius: 0, shadowOffsetY: 0, elevation: 0 },
  low: { shadowColor: '#000000', shadowOpacity: 0.18, shadowRadius: 6, shadowOffsetY: 2, elevation: 2 },
  mid: { shadowColor: '#000000', shadowOpacity: 0.28, shadowRadius: 14, shadowOffsetY: 6, elevation: 6 },
  high: { shadowColor: '#000000', shadowOpacity: 0.4, shadowRadius: 28, shadowOffsetY: 12, elevation: 12 },
} as const;

// ── Motion ───────────────────────────────────────────────────────────────────

export const motion = {
  duration: {
    fast: 120,
    base: 180,
    stateChange: 200,
    sheet: 280,
    pageTurn: 300,
    readerChrome: 300,
    readerIdle: 3500,
    toast: 3200,
  },
  /** Cubic-bezier control points. */
  easing: {
    standard: [0.2, 0, 0, 1],
    enter: [0.05, 0.7, 0.1, 1],
    exit: [0.3, 0, 0.8, 0.15],
  },
} as const satisfies {
  duration: Record<string, number>;
  easing: Record<'standard' | 'enter' | 'exit', readonly [number, number, number, number]>;
};

// ── Contrast ─────────────────────────────────────────────────────────────────

type Rgb = [number, number, number];

function parseColor(color: string, over: Rgb): Rgb {
  const hex = /^#([0-9a-f]{6})$/i.exec(color.trim());
  if (hex) {
    const n = parseInt(hex[1] ?? "", 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const m = /^rgba\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(0|1|0?\.\d+)\s*\)$/.exec(color.trim());
  if (!m) throw new Error(`contrastRatio: unsupported colour "${color}"`);
  const a = Number(m[4]);
  return [1, 2, 3].map((i, k) => Math.round(Number(m[i]) * a + (over[k] ?? 0) * (1 - a))) as Rgb;
}

function luminance([r, g, b]: Rgb): number {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/** WCAG 2.x contrast ratio. Translucent colours composite over the dark surface. */
export function contrastRatio(fg: string, bg: string): number {
  const base = parseColor(palette.dark.surface, [0, 0, 0]);
  const bgRgb = parseColor(bg, base);
  const a = luminance(parseColor(fg, bgRgb));
  const b = luminance(bgRgb);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

// ── Text pairs the UI uses (every one must reach 4.5:1) ──────────────────────

/** Opaque fills keep marked passages readable on all five paper tones. */
export const readerHighlights = {
  yellow: { bg: '#E3C56C', text: palette.dark.bg },
  green: { bg: '#A8CCA0', text: palette.dark.bg },
  blue: { bg: '#A5C8DB', text: palette.dark.bg },
  pink: { bg: '#DEAFBF', text: palette.dark.bg },
} as const;

function buildTextPairs(): Array<{ name: string; fg: string; bg: string }> {
  const pairs: Array<{ name: string; fg: string; bg: string }> = [];
  for (const mode of ['dark', 'light'] as const) {
    const p = palette[mode];
    for (const bgKey of ['bg', 'surface', 'surfaceRaised'] as const) {
      for (const fgKey of ['text', 'textSecondary', 'textMuted', 'accentText', 'danger', 'success'] as const) {
        pairs.push({ name: `${mode}.${fgKey} on ${bgKey}`, fg: p[fgKey], bg: p[bgKey] });
      }
    }
    pairs.push({ name: `${mode}.onAccent on accent`, fg: p.onAccent, bg: p.accent });
    pairs.push({ name: `${mode}.onDanger on dangerFill`, fg: p.onDanger, bg: p.dangerFill });
  }
  for (const [name, tone] of Object.entries(paperTones)) {
    pairs.push({ name: `paper tone ${name} accent`, fg: tone.accent, bg: tone.bg });
  }
  pairs.push({ name: 'archive card text on oxblood', fg: palette.dark.text, bg: brand.oxblood });
  pairs.push({ name: 'page text on page surface', fg: palette.dark.bg, bg: brand.pageSurface });
  for (const [name, highlight] of Object.entries(readerHighlights)) {
    pairs.push({ name: `reader highlight ${name}`, fg: highlight.text, bg: highlight.bg });
  }
  return pairs;
}

export const textPairs: ReadonlyArray<{ name: string; fg: string; bg: string }> = buildTextPairs();
