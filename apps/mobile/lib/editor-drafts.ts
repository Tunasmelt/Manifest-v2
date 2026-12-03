import type { CanvasContent, Page } from "@manifest/types";

interface DraftStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

export type TextDraft = { id: string; text: string; baseUpdatedAt: string };

export async function readTextDrafts(_storage: DraftStorage, _uid: string, _documentId: string): Promise<TextDraft[]> {
  return [];
}

export async function writeTextDrafts(_storage: DraftStorage, _uid: string, _documentId: string, _drafts: TextDraft[]): Promise<void> {}

export function textDraftStatus(_draft: TextDraft, _page?: Pick<Page, "content" | "updatedAt">): "saved" | "ready" | "conflict" {
  return "conflict";
}

export function buildPageContent(content: CanvasContent, _text: string): CanvasContent {
  return content;
}
