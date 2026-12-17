"use client";

import { useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { renderFlowNodesHTML } from "@manifest/editor";
import { paginateFlow, type FlowMeasure, type FlowPageSplit } from "@manifest/core";
import type { FlowDoc } from "@manifest/types";

// FEAT-046 REQ-159: the reader shows flow content with the editor's markup (renderFlowHTML) and splits it into pages
// with the same measurements and paginateFlow as the editor. Each split is one reader page.

type Props = {
  page: { id: string; flow: FlowDoc };
  /** Page measurement; defaults to the laid-out node heights. */
  measure?: (root: HTMLElement) => FlowMeasure[];
  /** Comments on a node with a blockId (public documents). */
  onCommentClick?: ((pageId: string, blockId: string) => void) | undefined;
  commentCounts?: Record<string, number>;
};

function measureNodes(root: HTMLElement): FlowMeasure[] {
  return [...root.children].map((element, index) => {
    const style = window.getComputedStyle(element);
    const margins = (parseFloat(style.marginTop) || 0) + (parseFloat(style.marginBottom) || 0);
    return { index, kind: element.tagName === "FIGURE" ? "image" as const : "text" as const, height: element.getBoundingClientRect().height + margins };
  });
}

const escapeAttribute = (value: string) => value.replace(/&/g, "&amp;").replace(/"/g, "&quot;");

export function FlowPage({ page, measure, onCommentClick, commentCounts = {} }: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLDivElement>(null);
  const [splits, setSplits] = useState<FlowPageSplit[] | null>(null);
  // Stored flow content passed FlowDocSchema when it was saved.
  const parts = useMemo(() => renderFlowNodesHTML(page.flow), [page.flow]);
  const whole = useMemo(() => parts.join(""), [parts]);

  // The split pages are the reader pages: the sheet around them stops being one.
  useLayoutEffect(() => {
    const sheet = rootRef.current?.parentElement?.closest("[data-reader-page]");
    if (!sheet) return;
    sheet.removeAttribute("data-reader-page");
    sheet.setAttribute("data-reader-sheet", "");
    return () => {
      sheet.removeAttribute("data-reader-sheet");
      sheet.setAttribute("data-reader-page", "");
    };
  }, []);

  useLayoutEffect(() => {
    const measuring = measureRef.current;
    if (!measuring) return;
    const height = measuring.clientHeight || measuring.parentElement?.clientHeight || 0;
    const measured = (measure ?? measureNodes)(measuring);
    setSplits(height > 0 ? paginateFlow(measured, height) : [{ items: parts.map((_, index) => ({ index })) }]);
  }, [measure, parts]);

  const blockIds = page.flow.content.map((node) => (node.attrs as { blockId?: string } | undefined)?.blockId);
  const htmlFor = (split: FlowPageSplit) => {
    const seen = new Set<number>();
    let html = "";
    for (const { index } of split.items) {
      if (seen.has(index) || parts[index] === undefined) continue;
      seen.add(index);
      const blockId = blockIds[index];
      if (onCommentClick && blockId) {
        const count = commentCounts[blockId] ?? 0;
        const label = count > 0 ? `${count} comment${count === 1 ? "" : "s"}` : "Add comment";
        html += `<div class="flow-commentable" style="position: relative">${parts[index]}<button type="button" data-comment-block="${escapeAttribute(blockId)}" aria-label="${label}" title="${label}">${count > 0 ? count : "+"}</button></div>`;
      } else {
        html += parts[index];
      }
    }
    return html;
  };

  function handleClick(event: MouseEvent<HTMLElement>) {
    const button = (event.target as HTMLElement).closest?.("button[data-comment-block]");
    const blockId = button?.getAttribute("data-comment-block");
    if (!blockId || !onCommentClick) return;
    event.stopPropagation();
    onCommentClick(page.id, blockId);
  }

  return (
    <div ref={rootRef} className="flow-reader" style={{ position: "relative", width: "100%", height: "100%" }}>
      {splits === null ? (
        <div
          ref={measureRef}
          aria-hidden="true"
          style={{ position: "absolute", inset: 0, visibility: "hidden" }}
          // eslint-disable-next-line react/no-danger
          dangerouslySetInnerHTML={{ __html: whole }}
        />
      ) : splits.map((split, index) => (
        <section
          key={index}
          data-reader-page=""
          aria-label={`Page part ${index + 1}`}
          onClick={handleClick}
          style={{ position: "relative", overflow: "hidden", marginBottom: index < splits.length - 1 ? 24 : 0 }}
          // eslint-disable-next-line react/no-danger
          dangerouslySetInnerHTML={{ __html: htmlFor(split) }}
        />
      ))}
    </div>
  );
}

export default FlowPage;
