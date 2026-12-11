import type { CanvasBlock, CanvasContent, Page } from "@manifest/types";

export interface CanvasStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}
export type CanvasPatch = { text?: string; attribution?: string; color?: "gold" | "ember" | "sage" | "stone" };
export type CanvasSnapshot = {
  page: Page; content: CanvasContent;
  status: "saved" | "unsaved" | "saving" | "error" | "conflict";
  error?: string;
};
export interface CanvasController {
  snapshot(): CanvasSnapshot;
  edit(content: CanvasContent): Promise<void>;
  flush(): Promise<boolean>;
  useServerPage(page: Page): Promise<void>;
}
export function canvasBlockText(_block: CanvasBlock): string { throw new Error("Not implemented"); }
export function updateCanvasBlock(_content: CanvasContent, _blockId: string, _patch: CanvasPatch): CanvasContent {
  throw new Error("Not implemented");
}
export async function createCanvasPageEditor(_options: {
  storage: CanvasStorage; uid: string; documentId: string; page: Page;
  save(blocks: CanvasBlock[], expectedUpdatedAt: string): Promise<Page>;
}): Promise<CanvasController> { throw new Error("Not implemented"); }
