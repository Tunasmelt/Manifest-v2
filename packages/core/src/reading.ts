import { TYPOGRAPHY_PRESETS, type TypographyPreset } from './constants';
import { countFlowWords } from './flow';

type WordCountBlock = { type: "image" } | { type: "text" | "quote" | "highlight"; content: string };

function textOf(node: unknown): string {
  if (node === null || typeof node !== 'object') return '';
  const { type, text, content } = node as {
    type?: string;
    text?: unknown;
    content?: unknown;
  };

  if (type === 'text' && typeof text === 'string') return text;
  if (type === 'hardBreak') return ' ';
  if (!Array.isArray(content)) return '';

  // Text marks may split one word across adjacent nodes in the same block.
  const hasInlineContent = type === 'paragraph' || type === 'heading' || type === 'codeBlock';
  return content.map(textOf).join(hasInlineContent ? '' : ' ');
}

type WordCountContent = { blocks: readonly WordCountBlock[]; flow?: { content: readonly unknown[] } };

/**
 * Count words in block bodies, or in a page's flow content when it has one (FEAT-045).
 * Image zones, float images and quote attributions on block pages are excluded.
 */
export function countWords(input: readonly WordCountBlock[] | WordCountContent): number {
  if (!Array.isArray(input)) {
    const content = input as WordCountContent;
    return content.flow ? countFlowWords(content.flow) : countWords(content.blocks);
  }
  const blocks = input as readonly WordCountBlock[];
  let total = 0;
  for (const block of blocks) {
    if (block.type === 'image') continue;

    let document: unknown;
    try {
      document = JSON.parse(block.content);
    } catch {
      // Older editor data can contain plain text.
      document = { type: 'text', text: block.content };
    }
    total += textOf(document).match(/\S+/g)?.length ?? 0;
  }
  return total;
}

/** Estimate minutes at the preset's reading speed, with a minimum of one for any text. */
export function estimateReadMinutes(wordCount: number, preset: TypographyPreset): number {
  if (wordCount <= 0) return 0;
  return Math.max(1, Math.round(wordCount / TYPOGRAPHY_PRESETS[preset].wordsPerMinute));
}
