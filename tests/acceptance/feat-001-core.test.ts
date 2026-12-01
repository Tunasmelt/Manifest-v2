// FEAT-001 acceptance tests — core logic (word count, read time, content-state
// transitions, search tokens, image dimensions, typography presets, moods).
// Expected values come from docs/features/FEAT-001.md, not from the code.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  canSchedule,
  canTransition,
  countWords,
  estimateReadMinutes,
  isMood,
  MOODS,
  parseImageDimensions,
  toSearchTokens,
  TYPOGRAPHY_PRESETS,
} from '@manifest/core';

// Run fn and hand back its value, or the thrown error as a value, so every
// failure shows up as an assertion on the result.
function attempt<T>(fn: () => T): T | Error {
  try {
    return fn();
  } catch (e) {
    return e instanceof Error ? e : new Error(String(e));
  }
}

function fixture(name: string): Uint8Array {
  const buf = readFileSync(join(__dirname, 'fixtures', name));
  return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
}

type Node = { type: string; text?: string; marks?: { type: string }[]; attrs?: object; content?: Node[] };
const doc = (...content: Node[]): string => JSON.stringify({ type: 'doc', content });
const p = (...content: Node[]): Node => ({ type: 'paragraph', content });
const t = (text: string, ...marks: string[]): Node =>
  marks.length ? { type: 'text', text, marks: marks.map((m) => ({ type: m })) } : { type: 'text', text };

const base = { x: 0, y: 0, width: 100 };
const textBlock = (id: string, content: string) => ({ ...base, type: 'text' as const, id, content, alignment: 'left' as const });
const quoteBlock = (id: string, content: string) => ({ ...base, type: 'quote' as const, id, content, attribution: 'Someone Famous Indeed' });
const highlightBlock = (id: string, content: string) => ({ ...base, type: 'highlight' as const, id, content, color: 'gold' as const });
const imageZone = (id: string) => ({ ...base, type: 'image' as const, id, height: 80, alt: 'a long alt text describing the picture' });

const PRESETS = ['novel', 'journal', 'magazine'] as const;

describe('FEAT-001 core logic', () => {
  it('[REQ-001.a] words in text, quote and highlight blocks are counted; image zones count zero', () => {
    const blocks = [
      textBlock('b1', doc(p(t('the quick brown fox')))), // 4
      quoteBlock('b2', doc(p(t('to be or not to be')))), // 6
      highlightBlock('b3', doc(p(t('remember this')))), // 2
      imageZone('b4'), // 0
    ];
    expect(attempt(() => countWords(blocks))).toBe(12);
    expect(attempt(() => countWords([imageZone('only-image')]))).toBe(0);
  });

  it('[REQ-001.b] read time uses the preset words-per-minute and is at least 1 minute for a non-empty document', () => {
    for (const preset of PRESETS) {
      const wpm = TYPOGRAPHY_PRESETS[preset]?.wordsPerMinute as number;
      expect(typeof wpm === 'number' && wpm > 0, `${preset} wordsPerMinute is a positive number`).toBe(true);
      expect(attempt(() => estimateReadMinutes(wpm * 10, preset)), `${preset} at 10×wpm`).toBe(10);
      expect(attempt(() => estimateReadMinutes(wpm * 3, preset)), `${preset} at 3×wpm`).toBe(3);
      expect(attempt(() => estimateReadMinutes(1, preset)), `${preset} with 1 word`).toBe(1);
    }
  });

  it('[REQ-002.a] content state: private→draft, draft→public, public→draft, draft→private allowed; private→public rejected', () => {
    expect(attempt(() => canTransition('private', 'draft'))).toEqual({ ok: true });
    expect(attempt(() => canTransition('draft', 'public'))).toEqual({ ok: true });
    expect(attempt(() => canTransition('public', 'draft'))).toEqual({ ok: true });
    expect(attempt(() => canTransition('draft', 'private'))).toEqual({ ok: true });
    const rejected = attempt(() => canTransition('private', 'public'));
    expect(rejected).toMatchObject({ ok: false });
    expect((rejected as { reason?: unknown }).reason).toEqual(expect.any(String));
  });

  it('[REQ-002.b] a scheduled publish is allowed only for a draft with a time in the future', () => {
    const now = new Date('2026-06-01T12:00:00Z');
    const future = new Date('2026-06-02T12:00:00Z');
    const past = new Date('2026-05-31T12:00:00Z');
    expect(attempt(() => canSchedule('draft', future, now))).toEqual({ ok: true });
    expect(attempt(() => canSchedule('draft', past, now))).toMatchObject({ ok: false });
    expect(attempt(() => canSchedule('draft', new Date(now), now))).toMatchObject({ ok: false });
    expect(attempt(() => canSchedule('private', future, now))).toMatchObject({ ok: false });
    expect(attempt(() => canSchedule('public', future, now))).toMatchObject({ ok: false });
  });

  it('[REQ-003.a] search tokens are lowercase, unique, without punctuation or stop words, capped at 50', () => {
    const tokens = attempt(() =>
      toSearchTokens({
        title: 'The Quiet HARBOR and the Dawn!',
        excerpt: 'A story of light, quiet light.',
        authorUsername: 'mayawrites',
      }),
    );
    expect(Array.isArray(tokens)).toBe(true);
    const list = tokens as string[];
    expect(new Set(list)).toEqual(new Set(['quiet', 'harbor', 'dawn', 'story', 'light', 'mayawrites']));
    expect(list.length).toBe(new Set(list).size);
    for (const tok of list) {
      expect(tok).toBe(tok.toLowerCase());
      expect(tok).toMatch(/^[\p{L}\p{N}]+$/u);
    }
    for (const stop of ['the', 'and', 'a', 'of']) expect(list).not.toContain(stop);

    const many = Array.from({ length: 80 }, (_, i) => `word${String.fromCharCode(97 + (i % 26))}${Math.floor(i / 26)}x`);
    const capped = attempt(() => toSearchTokens({ title: many.join(' '), authorUsername: 'mayawrites' }));
    expect(Array.isArray(capped) ? capped.length : capped).toBe(50);
  });

  it('[REQ-004.a] JPEG, PNG and WebP fixtures return their real width and height', () => {
    expect(attempt(() => parseImageDimensions(fixture('pixel.png'))), 'pixel.png').toEqual({ width: 2, height: 3 });
    for (const name of ['pixel.jpg', 'pixel.webp', 'pixel-lossless.webp']) {
      expect(attempt(() => parseImageDimensions(fixture(name))), name).toEqual({ width: 1, height: 1 });
    }
  });

  it('[REQ-005.a] typography presets novel, journal and magazine each define family, size, line height and words-per-minute', () => {
    expect(Object.keys(TYPOGRAPHY_PRESETS).sort()).toEqual(['journal', 'magazine', 'novel']);
    for (const preset of PRESETS) {
      const spec = TYPOGRAPHY_PRESETS[preset];
      expect(spec, preset).toBeDefined();
      expect(typeof spec?.family === 'string' && spec.family.length > 0, `${preset}.family`).toBe(true);
      for (const key of ['size', 'lineHeight', 'wordsPerMinute'] as const) {
        const v = spec?.[key];
        expect(typeof v === 'number' && v > 0, `${preset}.${key} is a positive number`).toBe(true);
      }
    }
  });

  it('[REQ-005.b] the mood vocabulary is a fixed list and unknown moods are rejected', () => {
    expect(MOODS.length).toBeGreaterThan(0);
    expect(new Set(MOODS).size).toBe(MOODS.length);
    for (const mood of MOODS) {
      expect(typeof mood).toBe('string');
      expect(attempt(() => isMood(mood)), mood).toBe(true);
    }
    expect(attempt(() => isMood('not-a-real-mood'))).toBe(false);
    expect(attempt(() => isMood(''))).toBe(false);
  });

  it('[EC-1] an empty document has zero words and zero read time', () => {
    expect(attempt(() => countWords([]))).toBe(0);
    expect(attempt(() => countWords([textBlock('e1', doc())]))).toBe(0);
    expect(attempt(() => countWords([textBlock('e2', doc(p()))]))).toBe(0);
    for (const preset of PRESETS) {
      expect(attempt(() => estimateReadMinutes(0, preset)), preset).toBe(0);
    }
  });

  it('[EC-2] unsupported or truncated image bytes return null instead of throwing', () => {
    expect(attempt(() => parseImageDimensions(new Uint8Array([1, 2, 3, 4, 5])))).toBeNull();
    expect(attempt(() => parseImageDimensions(new Uint8Array([])))).toBeNull();
    expect(attempt(() => parseImageDimensions(fixture('pixel.png').slice(0, 10))), 'truncated png').toBeNull();
    expect(attempt(() => parseImageDimensions(fixture('pixel.jpg').slice(0, 4))), 'truncated jpeg').toBeNull();
    expect(attempt(() => parseImageDimensions(fixture('pixel.webp').slice(0, 16))), 'truncated webp').toBeNull();
  });

  it('[EC-3] TipTap JSON with nested marks and lists still counts every word once', () => {
    const content = doc(
      { type: 'heading', attrs: { level: 2 }, content: [t('Opening '), t('lines', 'italic')] }, // 2
      p(t('The '), t('quick', 'bold'), t(' brown', 'bold', 'italic'), t(' fox', 'link')), // 4
      {
        type: 'bulletList',
        content: [
          { type: 'listItem', content: [p(t('one '), t('two', 'bold'))] }, // 2
          {
            type: 'listItem',
            content: [
              p(t('three')), // 1
              {
                type: 'orderedList',
                content: [{ type: 'listItem', content: [p(t('four five', 'italic'), { type: 'hardBreak' }, t('six'))] }], // 3
              },
            ],
          },
        ],
      },
    );
    expect(attempt(() => countWords([textBlock('n1', content)]))).toBe(12);
  });
});
