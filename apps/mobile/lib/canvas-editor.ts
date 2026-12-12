import { CanvasContentSchema, PageSchema, type CanvasBlock, type CanvasContent, type Page } from "@manifest/types";
import { z } from "zod";
import { DbError } from "@manifest/db";
import { extractTextNode, plainToTipTap } from "./editor-drafts";

export interface CanvasStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}
export type CanvasPatch = { text?: string; attribution?: string; color?: "gold" | "ember" | "sage" | "stone" };
export type CanvasSnapshot = {
  page: Page; content: CanvasContent;
  status: "saved" | "unsaved" | "saving" | "error" | "conflict";
  error?: string | undefined;
};
export interface CanvasController {
  snapshot(): CanvasSnapshot;
  edit(content: CanvasContent): Promise<void>;
  flush(): Promise<boolean>;
  useServerPage(page: Page): Promise<void>;
}
export function canvasBlockText(block: CanvasBlock): string {
  if (block.type === "image") return "";
  try { return extractTextNode(JSON.parse(block.content)).trim(); }
  catch { return block.content; }
}
const PatchSchema = z.object({ text: z.string().optional(), attribution: z.string().optional(), color: z.enum(["gold", "ember", "sage", "stone"]).optional() }).strict();
export function updateCanvasBlock(content: CanvasContent, blockId: string, patch: CanvasPatch): CanvasContent {
  const valid = PatchSchema.parse(patch);
  const block = content.blocks.find(item => item.id === blockId);
  if (!block || block.type === "image" || (valid.attribution !== undefined && block.type !== "quote") ||
      (valid.color !== undefined && block.type !== "highlight")) throw new Error("Choose a compatible canvas block.");
  const updated = { ...block, ...(valid.text === undefined ? {} : { content: plainToTipTap(valid.text) }),
    ...(block.type === "quote" && valid.attribution !== undefined ? { attribution: valid.attribution } : {}),
    ...(block.type === "highlight" && valid.color !== undefined ? { color: valid.color } : {}) };
  return { ...content, blocks: content.blocks.map(item => item.id === blockId ? updated : item) };
}
const DraftSchema = z.object({ uid: z.string(), documentId: z.string(), pageId: z.string(),
  baseUpdatedAt: PageSchema.shape.updatedAt, content: CanvasContentSchema });
type Draft = z.infer<typeof DraftSchema>;
let storageWrites: Promise<unknown> = Promise.resolve();
function orderedWrite(write: () => Promise<void>): Promise<void> {
  const result = storageWrites.then(write);
  storageWrites = result.catch(() => undefined);
  return result;
}
const same = (a: CanvasContent, b: CanvasContent) => JSON.stringify(a) === JSON.stringify(b);

export async function createCanvasPageEditor(options: {
  storage: CanvasStorage; uid: string; documentId: string; page: Page;
  save(blocks: CanvasBlock[], expectedUpdatedAt: string): Promise<Page>;
}): Promise<CanvasController> {
  const { storage, uid, documentId } = options;
  let page = PageSchema.parse(options.page);
  if (!uid || page.documentId !== documentId) throw new Error("Invalid canvas page.");
  const key = `manifest:canvas-draft:${JSON.stringify([uid, documentId, page.id])}`;
  let draft: Draft | null = null;
  let status: CanvasSnapshot["status"] = "saved";
  let message: string | undefined;
  let inFlight: Promise<boolean> | null = null;
  const persist = (value: Draft | null) => {
    const encoded = value ? JSON.stringify(value) : null;
    return orderedWrite(() => encoded === null ? storage.removeItem(key) : storage.setItem(key, encoded));
  };
  await storageWrites;
  const raw = await storage.getItem(key);
  if (raw) {
    let parsed: ReturnType<typeof DraftSchema.safeParse> | undefined;
    try { parsed = DraftSchema.safeParse(JSON.parse(raw)); } catch { /* An invalid draft is never saved. */ }
    if (parsed?.success && parsed.data.uid === uid && parsed.data.documentId === documentId && parsed.data.pageId === page.id) {
      draft = parsed.data;
      if (same(draft.content, page.content)) { await persist(null); draft = null; }
      else status = draft.baseUpdatedAt === page.updatedAt ? "unsaved" : "conflict";
    }
  }
  function failed(error: unknown) {
    status = ["conflict", "not-found"].includes(DbError.from(error).kind) ? "conflict" : "error";
    message = status === "conflict" ? "This page changed on the server. Your local draft is kept." :
      error instanceof Error ? error.message : "Couldn't save this page. Try again.";
  }
  return {
    snapshot() { return { page, content: draft?.content ?? page.content, status, error: message }; },
    async edit(content) {
      const valid = CanvasContentSchema.parse(content);
      draft = { uid, documentId, pageId: page.id, baseUpdatedAt: draft?.baseUpdatedAt ?? page.updatedAt, content: valid };
      if (status !== "conflict") status = "unsaved";
      message = undefined;
      try { await persist(draft); }
      catch (error) { failed(new Error("Couldn't keep this edit on this device. Free storage and retry.")); throw error; }
    },
    flush() {
      if (inFlight) return inFlight;
      if (status === "conflict") return Promise.resolve(false);
      inFlight = (async () => {
        if (!draft) return true;
        try {
          const saving = draft;
          status = "saving";
          message = undefined;
          await persist(saving);
          if (!same(saving.content, page.content)) {
            const saved = PageSchema.parse(await options.save(saving.content.blocks, saving.baseUpdatedAt));
            if (saved.id !== page.id || saved.documentId !== documentId || saved.updatedAt === saving.baseUpdatedAt || !same(saved.content, saving.content)) {
              throw new Error("The server returned a different canvas page. Your draft is kept.");
            }
            page = saved;
          }
          if (draft === saving) {
            await persist(null);
            // An edit during the storage acknowledgement owns its newer write.
            if (draft === saving) draft = null;
          }
          if (draft) {
            draft = { ...draft!, baseUpdatedAt: page.updatedAt };
            await persist(draft);
          }
          status = draft ? "unsaved" : "saved";
          return !draft;
        } catch (error) { failed(error); return false; }
      })().finally(() => { inFlight = null; });
      return inFlight;
    },
    async useServerPage(serverPage) {
      if (inFlight) throw new Error("Wait for the save to finish.");
      const next = PageSchema.parse(serverPage);
      if (next.id !== page.id || next.documentId !== documentId) throw new Error("Invalid canvas page.");
      await persist(null);
      page = next;
      draft = null;
      status = "saved";
      message = undefined;
    },
  };
}
