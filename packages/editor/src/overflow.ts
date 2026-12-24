import type { FlowPageSplit } from "@manifest/core";
import type { FlowDoc, FlowNode } from "@manifest/types";

/** The number of leading nodes that stay on the page: every node that starts in the first split. */
export function keptNodeCount(splits: readonly FlowPageSplit[]): number {
  const first = splits[0]?.items ?? [];
  return first.length ? Math.max(...first.map((item) => item.index)) + 1 : 0;
}

const isLoneEmptyParagraph = (content: readonly FlowNode[]) =>
  content.length === 1 && content[0]!.type === "paragraph" && !content[0]!.content?.length;

/**
 * Page overflow (REQ-158): the nodes of `pages[pageIndex]` after its first split (per `paginateFlow`) move to the start
 * of the next page's flow content, or to a new page after it when there is none (`created`). A node split by lines
 * stays whole on the page where it starts.
 */
export function moveOverflow(
  pages: FlowDoc[], pageIndex: number, splits: FlowPageSplit[],
): { pages: FlowDoc[]; created: boolean } {
  const page = pages[pageIndex];
  const keep = keptNodeCount(splits);
  if (!page || splits.length < 2 || keep <= 0 || keep >= page.content.length) return { pages, created: false };
  const moved = page.content.slice(keep);
  const result = [...pages];
  result[pageIndex] = { ...page, content: page.content.slice(0, keep) };
  const next = pages[pageIndex + 1];
  if (next) {
    result[pageIndex + 1] = { ...next, content: [...moved, ...(isLoneEmptyParagraph(next.content) ? [] : next.content)] };
    return { pages: result, created: false };
  }
  result.splice(pageIndex + 1, 0, { type: "doc", content: moved });
  return { pages: result, created: true };
}
