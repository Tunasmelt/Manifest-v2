// FEAT-026 design tokens. Stub for the red run: the agreed exports exist but hold no values yet.
export type Palette = Record<string, string>;
export const palette: { dark: Palette; light: Palette } = { dark: {}, light: {} };
export const paperTones: Record<string, { bg: string; text: string; textMuted: string; rule: string; accent: string; label: string }> = {};
export const contentStateColors: Record<string, { bg: string; text: string; label: string }> = {};
export const typeScale: Record<string, Record<string, { fontFamily: string; fontSize: number; lineHeight: number; letterSpacing: number }>> = {};
export const space: readonly number[] = [];
export const radius: Record<string, number> = {};
export const elevation: Record<string, { shadowOpacity: number; shadowRadius: number; elevation: number }> = {};
export const motion = {
  duration: { fast: 0, base: 0, stateChange: 0, pageTurn: 0, readerChrome: 0, readerIdle: 0 },
  easing: {} as Record<string, readonly [number, number, number, number]>,
};
export const textPairs: ReadonlyArray<{ name: string; fg: string; bg: string }> = [];
export function contrastRatio(_fg: string, _bg: string): number {
  return 0;
}
