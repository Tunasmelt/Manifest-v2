export interface TypographySpec {
  family: string;
  size: number;
  lineHeight: number;
  wordsPerMinute: number;
}

export const TYPOGRAPHY_PRESETS = {
  novel: { family: 'serif', size: 19, lineHeight: 1.7, wordsPerMinute: 250 },
  journal: { family: 'sans', size: 17, lineHeight: 1.75, wordsPerMinute: 265 },
  magazine: { family: 'serif', size: 18, lineHeight: 1.55, wordsPerMinute: 240 },
} satisfies Record<string, TypographySpec>;

export type TypographyPreset = keyof typeof TYPOGRAPHY_PRESETS;

export const MOODS: readonly string[] = Object.freeze([
  'melancholic',
  'hopeful',
  'restless',
  'tender',
  'wry',
  'unsettling',
  'contemplative',
  'urgent',
  'playful',
  'bleak',
  'luminous',
  'matter-of-fact',
]);

export function isMood(value: string): boolean {
  return MOODS.includes(value);
}
