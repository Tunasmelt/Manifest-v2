export interface HighlightAnchor {
  startOffset: number;
  endOffset: number;
}

export function anchorQuote(text: string, quote: string, original: HighlightAnchor): HighlightAnchor | null {
  if (!quote.trim()) return null;
  if (original.startOffset >= 0 && original.endOffset - original.startOffset === quote.length
      && text.slice(original.startOffset, original.endOffset) === quote) return original;

  const startOffset = text.indexOf(quote);
  if (startOffset < 0 || text.indexOf(quote, startOffset + 1) >= 0) return null;
  return { startOffset, endOffset: startOffset + quote.length };
}
