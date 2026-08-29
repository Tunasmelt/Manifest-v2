"use client";

import { useEffect, useRef } from "react";
import { useEditorStore } from "@manifest/db/stores/editor";
import { savePageContent } from "@/lib/actions/documents";

const AUTOSAVE_DELAY_MS = 3000;

/**
 * Watches the active page content. Whenever the content changes (store marks
 * it as "unsaved"), a debounced save fires after AUTOSAVE_DELAY_MS.
 *
 * Key design decisions:
 * - We watch content identity via a ref (not saveStatus) to avoid the
 *   self-cancellation bug where setSaveStatus("saving") triggers a re-run
 *   that immediately cancels its own timer.
 * - "saving" / "saved" / "unsaved" status is updated outside the debounce
 *   trigger path so it doesn't create feedback loops.
 */
export function useAutosave(documentId: string) {
  const { pages, activePageIndex, setSaveStatus } = useEditorStore();

  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Track the content string of the last successfully saved version
  const lastSavedContentRef = useRef<string>("");
  // Track whether a save is currently in-flight (prevents double saves)
  const savingRef = useRef(false);

  const activePage = pages[activePageIndex];

  useEffect(() => {
    if (!activePage) return;

    const contentStr = JSON.stringify(activePage.content);

    // Nothing changed since last save
    if (contentStr === lastSavedContentRef.current) return;

    // Clear any previously scheduled save
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }

    // Schedule the debounced save
    timerRef.current = setTimeout(async () => {
      // Another save already running — re-schedule
      if (savingRef.current) {
        timerRef.current = setTimeout(async () => {
          await doSave(contentStr);
        }, AUTOSAVE_DELAY_MS);
        return;
      }
      await doSave(contentStr);
    }, AUTOSAVE_DELAY_MS);

    // Cleanup: cancel timer when page changes or component unmounts.
    // Does NOT fire on every saveStatus change, breaking the old loop.
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activePage?.id, activePage?.content, documentId]);

  async function doSave(contentStr: string) {
    if (!activePage) return;
    savingRef.current = true;
    setSaveStatus("saving");

    const wordCount = countWords(activePage.content);

    const result = await savePageContent(
      activePage.id,
      activePage.content,
      wordCount,
      documentId
    );

    savingRef.current = false;

    if (!result.error) {
      lastSavedContentRef.current = contentStr;
      setSaveStatus("saved");
    } else {
      // Revert so the indicator shows unsaved and user can retry
      setSaveStatus("unsaved");
      console.error("[autosave]", result.error);
    }
  }
}

// ── Word count helpers ────────────────────────────────────────────────────────

function countWords(content: { blocks: unknown[] }): number {
  let total = 0;
  for (const block of content.blocks) {
    if (
      typeof block === "object" &&
      block !== null &&
      "type" in block &&
      (block as { type: string }).type === "text" &&
      "content" in block
    ) {
      const raw = (block as { content: unknown }).content;
      const text = typeof raw === "string" ? extractTextFromTipTap(raw) : "";
      total += text.trim().split(/\s+/).filter(Boolean).length;
    }
  }
  return total;
}

function extractTextFromTipTap(json: string): string {
  try {
    return collectText(JSON.parse(json));
  } catch {
    return json;
  }
}

function collectText(node: unknown): string {
  if (typeof node !== "object" || node === null) return "";
  const n = node as Record<string, unknown>;
  if (n["type"] === "text" && typeof n["text"] === "string") return n["text"];
  const children = Array.isArray(n["content"]) ? (n["content"] as unknown[]) : [];
  return children.map(collectText).join(" ");
}
