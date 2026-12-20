"use client";

import { useEffect } from "react";
import { useEditorStore, type SaveStatus, type StorePage } from "@manifest/db/stores/editor";
import { savePageContent } from "@/lib/actions/documents";
import { pageDraftStatus, readPageDrafts, writePageDrafts, type PageDraft } from "@/lib/editor-drafts";

const AUTOSAVE_DELAY_MS = 3000;

/** FEAT-046: pages with flow content are saved by the flow editor (FlowSession), never as blocks here. */
const hasFlow = (page: Pick<StorePage, "content"> | undefined) => !!page?.content.flow;

export function useAutosave(documentId: string, viewerUid: string) {
  useEffect(() => {
    const pending = new Map<string, PageDraft>();
    const conflicts = new Set<string>();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let saving = false;
    let stopped = false;
    const { pages, setPages, setSaveStatus } = useEditorStore.getState();

    function persist() {
      try {
        writePageDrafts(window.sessionStorage, viewerUid, documentId, [...pending.values()]);
      } catch {
        // Saving and the unload guard still use the in-memory drafts.
      }
    }

    function showStatus(status: SaveStatus) {
      setSaveStatus(conflicts.size ? "conflict" : status);
    }

    try {
      for (const draft of readPageDrafts(window.sessionStorage, viewerUid, documentId)) {
        const page = pages.find(({ id }) => id === draft.id);
        if (hasFlow(page)) continue;
        const status = pageDraftStatus(draft, page);
        if (status === "saved") continue;
        pending.set(draft.id, draft);
        if (status === "conflict") conflicts.add(draft.id);
      }
      persist();
    } catch {
      // The editor can still save edits when session storage is blocked.
    }
    if (pending.size) {
      setPages(pages.map((page) => {
        const draft = pending.get(page.id);
        return draft ? { ...page, content: draft.content } : page;
      }));
      showStatus(navigator.onLine ? "unsaved" : "offline");
      schedule();
    }

    function schedule() {
      clearTimeout(timer);
      timer = setTimeout(() => void save(), AUTOSAVE_DELAY_MS);
    }

    async function save() {
      if (stopped || saving) return;
      const batch = [...pending.values()].filter(({ id }) => !conflicts.has(id));
      if (!batch.length) return;
      if (!navigator.onLine) {
        showStatus("offline");
        return;
      }
      saving = true;
      showStatus("saving");
      let failure: SaveStatus | undefined;
      const failed = new Set<PageDraft>();
      for (const draft of batch) {
        const { id, content, baseUpdatedAt } = draft;
        if (stopped || pending.get(id) !== draft) continue;
        const page = useEditorStore.getState().pages.find((page) => page.id === id);
        if (!page) continue;
        try {
          const result = await savePageContent(
            id, content, countWords(content), documentId, page.position, baseUpdatedAt,
            Intl.DateTimeFormat().resolvedOptions().timeZone,
          );
          if (stopped) return;
          const current = pending.get(id);
          if (!current) continue;
          if (result.kind === "conflict" || result.kind === "not-found") {
            conflicts.add(id);
            continue;
          }
          const { updatedAt } = result;
          if (result.error || !updatedAt) {
            failed.add(draft);
            failure = result.kind === "network" || !navigator.onLine ? "offline" : "error";
            continue;
          }
          if (current === draft || pageDraftStatus(current, { content, updatedAt }) === "saved") {
            pending.delete(id);
          } else {
            pending.set(id, { ...current, baseUpdatedAt: updatedAt });
          }
          persist();
          const state = useEditorStore.getState();
          if (state.documentId === documentId) {
            setPages(state.pages.map((page) => page.id === id ? { ...page, updatedAt } : page));
          }
        } catch {
          if (stopped) return;
          failed.add(draft);
          failure = navigator.onLine ? "error" : "offline";
        }
      }
      saving = false;
      if (stopped) return;
      showStatus(pending.size ? failure ?? "unsaved" : "saved");
      if ([...pending.values()].some((draft) => !conflicts.has(draft.id) && !failed.has(draft))) schedule();
    }

    const unsubscribe = useEditorStore.subscribe((state, previous) => {
      if (state.documentId !== documentId || state.pages === previous.pages) return;
      const previousById = new Map(previous.pages.map((page) => [page.id, page]));
      const currentIds = new Set(state.pages.map(({ id }) => id));
      let changed = false;
      for (const id of pending.keys()) {
        if (previousById.has(id) && !currentIds.has(id)) {
          pending.delete(id);
          conflicts.delete(id);
          changed = true;
        }
      }
      let edited = false;
      for (const page of state.pages) {
        const before = previousById.get(page.id);
        if (before && before.content !== page.content && (hasFlow(before) || hasFlow(page))) {
          // Flow content replaced the blocks (conversion), changed, or was undone: FlowSession saves this page.
          conflicts.delete(page.id);
          if (pending.delete(page.id)) changed = true;
          continue;
        }
        if (before && before.content !== page.content) {
          const baseUpdatedAt = pending.get(page.id)?.baseUpdatedAt ?? before.updatedAt ?? "";
          pending.set(page.id, { id: page.id, content: page.content, baseUpdatedAt });
          if (!baseUpdatedAt) conflicts.add(page.id);
          edited = true;
        }
      }
      if (changed || edited) persist();
      if (edited) {
        showStatus(navigator.onLine ? "unsaved" : "offline");
        if (navigator.onLine) schedule();
      } else if (!pending.size && !saving && previousById.size > state.pages.length) {
        showStatus("saved");
      }
    });

    function markOffline() {
      if (pending.size) showStatus("offline");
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
  }, [documentId, viewerUid]);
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
