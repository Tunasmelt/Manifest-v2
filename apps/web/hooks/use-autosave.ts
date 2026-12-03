"use client";

import { useEffect } from "react";
import { useEditorStore, type StorePage } from "@manifest/db/stores/editor";
import { savePageContent } from "@/lib/actions/documents";

const AUTOSAVE_DELAY_MS = 3000;

export function useAutosave(documentId: string) {
  useEffect(() => {
    const pending = new Map<string, StorePage>();
    const revisions = new Map<string, string>();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let saving = false;
    let stopped = false;
    const { setSaveStatus } = useEditorStore.getState();

    function schedule() {
      clearTimeout(timer);
      timer = setTimeout(() => void save(), AUTOSAVE_DELAY_MS);
    }

    async function save() {
      if (stopped || saving || pending.size === 0) return;
      if (!navigator.onLine) {
        setSaveStatus("offline");
        return;
      }
      saving = true;
      setSaveStatus("saving");
      let failed = false;
      const batch = [...pending];
      for (const [id, page] of batch) {
        if (stopped || pending.get(id) !== page) continue;
        try {
          const result = await savePageContent(
            id, page.content, countWords(page.content), documentId, page.position, revisions.get(id) ?? page.updatedAt,
            Intl.DateTimeFormat().resolvedOptions().timeZone,
          );
          if (stopped) return;
          if (result.error) {
            failed = true;
            setSaveStatus(result.kind === "network" || !navigator.onLine ? "offline" : "error");
          } else {
            if (result.updatedAt) revisions.set(id, result.updatedAt);
            if (pending.get(id) === page) pending.delete(id);
          }
        } catch {
          if (stopped) return;
          failed = true;
          setSaveStatus(navigator.onLine ? "error" : "offline");
        }
      }
      saving = false;
      if (stopped) return;
      if (!pending.size) setSaveStatus("saved");
      else if (!failed || [...pending].some(([id, page]) => !batch.some(([savedId, savedPage]) => id === savedId && page === savedPage))) schedule();
    }

    const unsubscribe = useEditorStore.subscribe((state, previous) => {
      if (state.documentId !== documentId || state.pages === previous.pages) return;
      const previousById = new Map(previous.pages.map((page) => [page.id, page]));
      const currentIds = new Set(state.pages.map(({ id }) => id));
      for (const id of pending.keys()) {
        if (!currentIds.has(id)) pending.delete(id);
      }
      let edited = false;
      for (const page of state.pages) {
        const before = previousById.get(page.id);
        if (before && before.content !== page.content) {
          pending.set(page.id, page);
          edited = true;
        }
      }
      if (edited) {
        if (!navigator.onLine) setSaveStatus("offline");
        else schedule();
      } else if (!pending.size && !saving && previousById.size > state.pages.length) {
        setSaveStatus("saved");
      }
    });

    function markOffline() {
      if (pending.size) setSaveStatus("offline");
    }

    function warnUnsaved(event: BeforeUnloadEvent) {
      if (!pending.size) return;
      event.preventDefault();
      event.returnValue = "";
    }

    window.addEventListener("online", schedule);
    window.addEventListener("offline", markOffline);
    window.addEventListener("beforeunload", warnUnsaved);
    return () => {
      stopped = true;
      clearTimeout(timer);
      unsubscribe();
      window.removeEventListener("online", schedule);
      window.removeEventListener("offline", markOffline);
      window.removeEventListener("beforeunload", warnUnsaved);
    };
  }, [documentId]);
}

function countWords(content: StorePage["content"]): number {
  return content.blocks.reduce((total, block) => {
    if (block.type !== "text") return total;
    let text = block.content;
    try {
      text = collectText(JSON.parse(text));
    } catch {
      // Older editor records can store plain text.
    }
    return total + text.split(/\s+/).filter(Boolean).length;
  }, 0);
}

function collectText(node: unknown): string {
  if (typeof node !== "object" || node === null) return "";
  const { type, text, content } = node as Record<string, unknown>;
  if (type === "text" && typeof text === "string") return text;
  return Array.isArray(content) ? content.map(collectText).join(" ") : "";
}
