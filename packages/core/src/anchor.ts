export interface HighlightAnchor {
  startOffset: number;
  endOffset: number;
}

export function anchorQuote(_text: string, _quote: string, _original: HighlightAnchor): HighlightAnchor | null {
  return null;
}
