import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import {
  canSchedule,
  canTransition,
  countWords,
  estimateReadMinutes,
  isMood,
  MOODS,
  parseImageDimensions,
  toSearchTokens,
} from '@manifest/core';

it('counts text across mark boundaries and separates words at hard breaks', () => {
  const content = {
    type: 'doc',
    content: [
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'un' },
          { type: 'text', text: 'broken', marks: [{ type: 'bold' }] },
          { type: 'hardBreak' },
          { type: 'text', text: 'word' },
        ],
      },
      { type: 'paragraph', content: [{ type: 'text', text: 'next paragraph' }] },
    ],
  };

  expect(countWords([{
    type: 'quote',
    id: 'quote',
    x: 0,
    y: 0,
    width: 100,
    content: JSON.stringify(content),
    attribution: 'Author Name',
  }])).toBe(4);
});

it('rounds reading minutes using the selected preset', () => {
  expect(estimateReadMinutes(390, 'novel')).toBe(2);
  expect(estimateReadMinutes(390, 'journal')).toBe(1);
});

it('uses the Manifest mood vocabulary with exact spelling', () => {
  expect(MOODS).toHaveLength(12);
  expect(isMood('matter-of-fact')).toBe(true);
  expect(isMood('Matter-of-fact')).toBe(false);
});

it('requires rollback through draft and rejects invalid schedule dates', () => {
  const valid = new Date('2026-06-01T12:00:00Z');
  const invalid = new Date(NaN);

  expect(canTransition('public', 'private')).toMatchObject({ ok: false });
  expect(canSchedule('draft', invalid, valid)).toMatchObject({ ok: false });
  expect(canSchedule('draft', valid, invalid)).toMatchObject({ ok: false });
});

it('preserves Unicode letters and de-duplicates words across search fields', () => {
  expect(toSearchTokens({
    title: 'CAFÉ, Café & the 海!',
    authorUsername: 'writer_42',
  })).toEqual(['café', '海', 'writer', '42']);
});

it('reads image subarrays and rejects a truncated image', () => {
  for (const [file, width, height] of [
    ['pixel.png', 2, 3],
    ['pixel.jpg', 1, 1],
    ['pixel.webp', 1, 1],
  ] as const) {
    const bytes = readFileSync(new URL('../acceptance/fixtures/' + file, import.meta.url));
    const padded = new Uint8Array(bytes.length + 5);
    padded.set(bytes, 5);

    expect(parseImageDimensions(padded.subarray(5)), file).toEqual({ width, height });
    expect(parseImageDimensions(padded.subarray(5, -2)), file).toBeNull();
  }
});
