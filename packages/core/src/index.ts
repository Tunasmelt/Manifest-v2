// FEAT-001 stub. Agreed interface only: every function throws and every
// constant is empty until the feature-dev role implements it.
import type { CanvasBlock, ContentState, TypographyPreset } from '@manifest/types';

const notImplemented = (name: string): never => {
  throw new Error(`@manifest/core: ${name} is not implemented yet (FEAT-001)`);
};

// REQ-001 — word count and read time
/** Words across a document's blocks (text, quote, highlight). Image zones count zero. */
export function countWords(_blocks: readonly CanvasBlock[]): number {
  return notImplemented('countWords');
}
/** Minutes to read `wordCount` words at the preset's words-per-minute; 0 for 0 words, else at least 1. */
export function estimateReadMinutes(_wordCount: number, _preset: TypographyPreset): number {
  return notImplemented('estimateReadMinutes');
}

// REQ-002 — content-state transitions and scheduled publish
export type TransitionResult = { ok: true } | { ok: false; reason: string };
export function canTransition(_from: ContentState, _to: ContentState): TransitionResult {
  return notImplemented('canTransition');
}
export function canSchedule(_state: ContentState, _at: Date, _now: Date): TransitionResult {
  return notImplemented('canSchedule');
}

// REQ-003 — search tokens
export interface SearchTokenInput {
  title: string;
  excerpt?: string;
  authorUsername: string;
}
export const MAX_SEARCH_TOKENS = 50;
export function toSearchTokens(_input: SearchTokenInput): string[] {
  return notImplemented('toSearchTokens');
}

// REQ-004 — image dimensions
export interface ImageDimensions {
  width: number;
  height: number;
}
/** Width and height read from JPEG, PNG or WebP bytes; null for anything else. */
export function parseImageDimensions(_bytes: Uint8Array): ImageDimensions | null {
  return notImplemented('parseImageDimensions');
}

// REQ-005 — typography presets and moods
export interface TypographySpec {
  family: string;
  size: number;
  lineHeight: number;
  wordsPerMinute: number;
}
export const TYPOGRAPHY_PRESETS = {} as Record<TypographyPreset, TypographySpec>;
export const MOODS: readonly string[] = [];
export function isMood(_value: string): boolean {
  return notImplemented('isMood');
}
