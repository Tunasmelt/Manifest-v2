import { describe, expect, test } from 'vitest';
import {
  contentStateColors,
  contrastRatio,
  elevation,
  motion,
  palette,
  paperTones,
  radius,
  space,
  textPairs,
  typeScale,
} from '../../packages/config/tokens';

// Independent WCAG 2.x contrast, so the tests do not trust the module's own helper.
function rgb(color: string, over?: [number, number, number]): [number, number, number] {
  const hex = /^#([0-9a-f]{6})$/i.exec(color);
  if (hex) {
    const n = parseInt(hex[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const m = /^rgba\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*([\d.]+)\s*\)$/.exec(color);
  if (!m || !over) throw new Error(`unparseable colour ${color}`);
  const a = Number(m[4]);
  return [1, 2, 3].map((i, k) => Math.round(Number(m[i]) * a + over[k] * (1 - a))) as [number, number, number];
}
function luminance([r, g, b]: [number, number, number]): number {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}
function ratio(fg: string, bg: string, over?: [number, number, number]): number {
  const bgRgb = rgb(bg, over);
  const a = luminance(rgb(fg, bgRgb));
  const b = luminance(bgRgb);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

const PALETTE_KEYS = [
  'bg', 'surface', 'surfaceRaised', 'border', 'borderStrong', 'text', 'textSecondary', 'textMuted',
  'accent', 'accentText', 'onAccent', 'danger', 'dangerFill', 'onDanger', 'success', 'focus', 'scrim',
];
const PAPER_TONES = ['cream', 'sepia', 'paper', 'night', 'truedark'];
const CONTENT_STATES = ['private', 'draft', 'scheduled', 'public'];
const PRESETS = ['novel', 'journal', 'magazine'];
const ROLES = ['display', 'title', 'heading', 'body', 'caption'];

describe('FEAT-026 design tokens', () => {
  test('[REQ-120.a] tokens cover colour, type scale per typography preset, spacing, radius, elevation and motion', () => {
    for (const mode of ['dark', 'light'] as const) {
      expect(Object.keys(palette[mode]).sort()).toEqual([...PALETTE_KEYS].sort());
    }
    expect(Object.keys(paperTones).sort()).toEqual([...PAPER_TONES].sort());
    expect(Object.keys(contentStateColors).sort()).toEqual([...CONTENT_STATES].sort());

    expect(Object.keys(typeScale).sort()).toEqual([...PRESETS].sort());
    for (const preset of PRESETS) {
      expect(Object.keys(typeScale[preset]).sort()).toEqual([...ROLES].sort());
      for (const role of ROLES) {
        const t = typeScale[preset][role];
        expect(t.fontFamily.length).toBeGreaterThan(0);
        expect(t.fontSize).toBeGreaterThan(0);
        expect(t.lineHeight).toBeGreaterThan(t.fontSize);
      }
      expect(typeScale[preset].body.lineHeight / typeScale[preset].body.fontSize).toBeCloseTo(1.75, 5);
    }

    expect(space.length).toBeGreaterThanOrEqual(6);
    for (let i = 1; i < space.length; i++) expect(space[i]).toBeGreaterThan(space[i - 1]);
    expect(Object.keys(radius).sort()).toEqual(['lg', 'md', 'pill', 'sm', 'xl']);
    expect(Object.keys(elevation).sort()).toEqual(['high', 'low', 'mid', 'none']);
    expect(elevation.none.elevation).toBe(0);
    expect(elevation.high.elevation).toBeGreaterThan(elevation.low.elevation);

    expect(motion.duration.pageTurn).toBe(300);
    expect(motion.duration.readerChrome).toBe(300);
    expect(motion.duration.stateChange).toBe(200);
    expect(motion.duration.readerIdle).toBe(3500);
    expect(Object.keys(motion.easing).sort()).toEqual(['enter', 'exit', 'standard']);
  });

  test('[REQ-121.a] every text colour meets 4.5:1 on its background, including every paper tone', () => {
    expect(textPairs.length).toBeGreaterThanOrEqual(20);
    const failures: string[] = [];
    for (const p of textPairs) {
      const r = ratio(p.fg, p.bg);
      if (r < 4.5) failures.push(`${p.name} ${r.toFixed(2)}`);
    }
    for (const tone of PAPER_TONES) {
      const t = paperTones[tone];
      for (const fg of [t.text, t.textMuted]) {
        const r = ratio(fg, t.bg);
        if (r < 4.5) failures.push(`paper tone ${tone} ${fg} ${r.toFixed(2)}`);
      }
    }
    const surface = rgb(palette.dark.surface);
    for (const state of CONTENT_STATES) {
      const c = contentStateColors[state];
      const r = ratio(c.text, c.bg, surface);
      if (r < 4.5) failures.push(`content state ${state} ${r.toFixed(2)}`);
    }
    expect(failures).toEqual([]);
  });

  test('[EC-1] contrast composites rgba over the dark surface and rejects malformed colours', () => {
    const c = contentStateColors.public;
    expect(contrastRatio(c.text, c.bg)).toBeCloseTo(ratio(c.text, c.bg, rgb(palette.dark.surface)), 2);
    expect(contrastRatio('#F2EDE3', '#14110F')).toBeCloseTo(ratio('#F2EDE3', '#14110F'), 2);
    expect(() => contrastRatio('not-a-colour', '#14110F')).toThrow();
  });
});
