import type { CanvasContent } from "@manifest/types";

export type PageDraft = { id: string; content: CanvasContent; baseUpdatedAt: string };
type DraftStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;
type ServerPage = { content: CanvasContent; updatedAt?: string };

export function readPageDrafts(_storage: DraftStorage, _uid: string, _documentId: string): PageDraft[] { return []; }
export function writePageDrafts(_storage: DraftStorage, _uid: string, _documentId: string, _drafts: PageDraft[]): void {}
export function pageDraftStatus(_draft: PageDraft, _page?: ServerPage): "saved" | "ready" | "conflict" { return "conflict"; }
