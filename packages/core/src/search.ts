export interface SearchTokenInput {
  title: string;
  excerpt?: string;
  authorUsername: string;
}

export const MAX_SEARCH_TOKENS = 50;

const stopWords = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'for', 'from', 'in', 'is', 'it',
  'of', 'on', 'or', 'that', 'the', 'this', 'to', 'was', 'were', 'with',
]);

export function toSearchTokens({ title, excerpt, authorUsername }: SearchTokenInput): string[] {
  const text = [title, excerpt, authorUsername].join(' ').normalize('NFC').toLowerCase();
  const tokens = new Set<string>();

  for (const [token] of text.matchAll(/[\p{L}\p{N}]+/gu)) {
    if (stopWords.has(token)) continue;
    tokens.add(token);
    if (tokens.size === MAX_SEARCH_TOKENS) break;
  }
  return [...tokens];
}
