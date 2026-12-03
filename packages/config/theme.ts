// ─────────────────────────────────────────────────────────────────────────────
// Manifest design tokens — dark editorial, gold accent
// Source of truth: Claude design system (tokens.jsx)
// ─────────────────────────────────────────────────────────────────────────────

export const colors = {
  // ── Ink (dark backgrounds) ──────────────────────────────────────────────────
  ink:         '#14110F', // app bg, deepest dark
  ink2:        '#1C1815', // card / surface bg
  ink3:        '#26211C', // elevated card
  ink4:        '#332C25', // border / divider
  inkLine:     '#3D352C', // hairline rule

  // ── Parchment (text on dark / base paper) ───────────────────────────────────
  paper:       '#F2EDE3', // primary warm white (text on dark, paper bg in reader)
  paper2:      '#E8E0D0', // slightly darker paper
  paperDim:    '#C4BBA9', // secondary text on dark
  paperMuted:  '#8A8275', // tertiary text
  paperSoft:   '#5C5648', // quaternary / ghost

  // ── Reader paper tones (named to match design) ──────────────────────────────
  cream:       '#F8F1E0', // warm white paper
  creamInk:    '#1A1410', // text on cream
  sepia:       '#EDE2CD', // classic sepia
  sepiaInk:    '#3D2E1F', // text on sepia
  night:       '#262320', // dim night mode
  nightInk:    '#D9D2C2', // text on night
  trueDark:    '#0D0B09', // true black reader
  trueDarkInk: '#D9D2C2', // text on true dark

  // ── Brand accents ────────────────────────────────────────────────────────────
  gold:        '#D4A24C', // primary brand accent (all CTAs, active states)
  goldDim:     '#A8803B', // gold hover / pressed
  goldGlow:    'rgba(212,162,76,0.2)', // gold ambient glow
  ember:       '#C75A3A', // published / live state
  sage:        '#7A9472', // draft state
  oxblood:     '#7A2E26', // deep accent (archive card bg)
  plum:        '#6B4E7C', // purple accent

  // ── Content state semantic colors ────────────────────────────────────────────
  privateBg:   'rgba(138,130,117,0.14)',
  privateFg:   '#A89F8E',
  draftBg:     'rgba(122,148,114,0.14)',
  draftFg:     '#A8C29F',
  scheduledBg: 'rgba(212,162,76,0.14)',
  scheduledFg: '#D4A24C',
  publicBg:    'rgba(199,90,58,0.16)',
  publicFg:    '#E08263',

  // ── Tailwind class aliases (bg-accent, text-accent, border-border, etc.) ─────
  // These preserve backward compat for existing Tailwind classes while
  // mapping them to the correct design values.
  accent:      '#D4A24C', // was teal — now gold
  accentDark:  '#A8803B', // gold hover
  muted:       '#8A8275', // paperMuted alias
  border:      '#332C25', // ink4 alias
  error:       '#C75A3A', // ember alias
  success:     '#7A9472', // sage alias
} as const;

// ─────────────────────────────────────────────────────────────────────────────
// Type stacks — match the design font system exactly
// ─────────────────────────────────────────────────────────────────────────────

export const fontFamilies = {
  sans:    `'Geist','Inter Tight',ui-sans-serif,system-ui,-apple-system,sans-serif`,
  serif:   `'Source Serif 4','Source Serif Pro',ui-serif,Georgia,serif`,
  display: `'Fraunces','Source Serif 4',ui-serif,Georgia,serif`,
  mono:    `'JetBrains Mono',ui-monospace,'SF Mono',monospace`,
} as const;

// ─────────────────────────────────────────────────────────────────────────────
// Typography presets — design names + design fonts
// ─────────────────────────────────────────────────────────────────────────────

export const typographyPresets = {
  novel: {
    fontFamily:       fontFamilies.serif,   // Source Serif 4
    fontSize:         16,
    lineHeight:       1.8,
    letterSpacing:    0.01,
    paragraphSpacing: 12,
    label:            'Source Serif',
    spec:             '16pt · 1.8',
  },
  journal: {
    fontFamily:       fontFamilies.display, // Fraunces italic
    fontSize:         15,
    lineHeight:       1.75,
    letterSpacing:    0.01,
    paragraphSpacing: 10,
    label:            'Fraunces',
    spec:             '15pt · 1.75',
  },
  magazine: {
    fontFamily:       fontFamilies.sans,    // Geist
    fontSize:         16,
    lineHeight:       1.55,
    letterSpacing:    0,
    paragraphSpacing: 8,
    label:            'Geist',
    spec:             '16pt · 1.55',
  },
} as const;

// ─────────────────────────────────────────────────────────────────────────────
// Canvas formats
// ─────────────────────────────────────────────────────────────────────────────

export const canvasFormats = {
  portrait:  { width: 794,  height: 1123, label: 'Portrait'  },
  landscape: { width: 1280, height: 720,  label: 'Landscape' },
  square:    { width: 1080, height: 1080, label: 'Square'    },
} as const;

// ─────────────────────────────────────────────────────────────────────────────
// Reader paper tones — 5 tones matching the design
// ─────────────────────────────────────────────────────────────────────────────

export const readerTones = {
  cream: {
    bg:   '#F8F1E0',
    fg:   '#1A1410',
    rule: '#D9C9A8',
    label: 'Cream',
  },
  sepia: {
    bg:   '#EDE2CD',
    fg:   '#3D2E1F',
    rule: '#C5A472',
    label: 'Sepia',
  },
  paper: {
    bg:   '#E8E0D0',
    fg:   '#14110F',
    rule: '#B8A88E',
    label: 'Paper',
  },
  night: {
    bg:   '#262320',
    fg:   '#D9D2C2',
    rule: '#5C5648',
    label: 'Night',
  },
  truedark: {
    bg:   '#0D0B09',
    fg:   '#D9D2C2',
    rule: '#3D352C',
    label: 'True Dark',
  },
} as const;

export type ReaderTone = keyof typeof readerTones;
export type ColorKey = keyof typeof colors;
export type TypographyPreset = keyof typeof typographyPresets;
export type CanvasFormat = keyof typeof canvasFormats;

export const readerPaperTones = {
  cream: { bg: colors.cream, fg: colors.creamInk, label: "Cream" },
  sepia: { bg: colors.sepia, fg: colors.sepiaInk, label: "Sepia" },
  paper: { bg: colors.paper2, fg: colors.ink, label: "Paper" },
  night: { bg: colors.night, fg: colors.nightInk, label: "Night" },
  truedark: { bg: colors.trueDark, fg: colors.trueDarkInk, label: "True Dark" },
} as const;
