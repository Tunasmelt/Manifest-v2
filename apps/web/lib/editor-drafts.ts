import { CanvasContentSchema, PageSchema, type CanvasContent } from "@manifest/types";

export type PageDraft = { id: string; content: CanvasContent; baseUpdatedAt: string };
type DraftStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;
type ServerPage = { content: CanvasContent; updatedAt?: string };

const PageDraftSchema = PageSchema.pick({ id: true, content: true }).extend({
  baseUpdatedAt: PageSchema.shape.updatedAt,
});

function draftKey(uid: string, documentId: string): string {
  return `manifest:page-drafts:${JSON.stringify([uid, documentId])}`;
}

function parseDrafts(value: string | null): unknown {
  try {
    return value === null ? null : JSON.parse(value);
  } catch {
    return null;
  }
}

export function readPageDrafts(storage: DraftStorage, uid: string, documentId: string): PageDraft[] {
  const entries = parseDrafts(storage.getItem(draftKey(uid, documentId)));
  if (!Array.isArray(entries)) return [];
  return entries.flatMap((entry) => {
    const draft = PageDraftSchema.safeParse(entry);
    return draft.success ? [draft.data] : [];
  });
}

export function writePageDrafts(storage: DraftStorage, uid: string, documentId: string, drafts: PageDraft[]): void {
  const key = draftKey(uid, documentId);
  if (drafts.length) storage.setItem(key, JSON.stringify(drafts));
  else storage.removeItem(key);
}

export function pageDraftStatus(draft: PageDraft, page?: ServerPage): "saved" | "ready" | "conflict" {
  if (!page) return "conflict";
  const draftContent = CanvasContentSchema.safeParse(draft.content);
  const pageContent = CanvasContentSchema.safeParse(page.content);
  if (draftContent.success && pageContent.success && JSON.stringify(draftContent.data) === JSON.stringify(pageContent.data)) {
    return "saved";
  }
  return page.updatedAt === draft.baseUpdatedAt ? "ready" : "conflict";
}
