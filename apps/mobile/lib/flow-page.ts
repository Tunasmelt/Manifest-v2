import { flowParagraphs } from "@manifest/core";

/**
 * FEAT-048: a page holding flow content is read-only on mobile until FEAT-047.
 * Returns its paragraphs, or null for block-only, missing or malformed content.
 */
export function readOnlyFlowPage(content: unknown): { paragraphs: string[] } | null {
  if (content === null || typeof content !== "object") return null;
  const flow = (content as { flow?: unknown }).flow;
  if (flow === null || typeof flow !== "object") return null;
  const nodes = (flow as { content?: unknown }).content;
  if (!Array.isArray(nodes)) return null;
  return { paragraphs: flowParagraphs({ content: nodes }) };
}
