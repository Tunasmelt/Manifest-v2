import { expect, it } from "vitest";
import type { CanvasContent, Page } from "@manifest/types";
import { canvasBlockText, createCanvasPageEditor, updateCanvasBlock } from "../../apps/mobile/lib/canvas-editor";

const content: CanvasContent = { blocks: [{ id: "body", type: "text", x: 4, y: 8, width: 80, alignment: "left", content: "Original" }] };
const page: Page = { id: "b5256b11-6dd7-4932-9103-cae318671849", documentId: "c678b77b-4ee1-4b11-b9c5-ce4551fddfc8", position: 0, content, createdAt: "2026-12-12T00:00:00.000Z", updatedAt: "2026-12-12T00:00:00.000Z" };

it("rejects invalid canvas patches without changing the source", () => {
  expect(() => updateCanvasBlock(content, "body", { color: "gold" })).toThrow();
  expect(() => updateCanvasBlock(content, "body", { text: 7 } as never)).toThrow();
  expect(content.blocks[0]).toMatchObject({ content: "Original", x: 4, y: 8 });
});

it("changes a block body while preserving its positioning and plain line breaks", () => {
  const updated = updateCanvasBlock(content, "body", { text: "One\nTwo\n\nThree" });
  expect(canvasBlockText(updated.blocks[0]!)).toBe("One\nTwo\n\nThree");
  expect(updated.blocks[0]).toMatchObject({ id: "body", x: 4, y: 8, width: 80, alignment: "left" });
  expect(content.blocks[0]).toMatchObject({ content: "Original" });
});

it("retains an edit when local storage fails and refuses an acknowledgement for another page", async () => {
  let broken = true;
  const values = new Map<string, string>();
  let saves = 0;
  const editor = await createCanvasPageEditor({ uid: "author", documentId: page.documentId, page,
    storage: { async getItem(key) { return values.get(key) ?? null; }, async setItem(key, value) { if (broken) throw new Error("Storage full"); values.set(key, value); }, async removeItem(key) { values.delete(key); } },
    async save(blocks) { saves++; return { ...page, id: "91622440-0190-4721-860a-63b23207e238", content: { blocks } }; },
  });
  const edited = updateCanvasBlock(content, "body", { text: "Keep me" });
  await expect(editor.edit(edited)).rejects.toThrow();
  expect(editor.snapshot()).toMatchObject({ content: edited, status: "error" });
  expect(await editor.flush()).toBe(false);
  expect(saves).toBe(0);
  broken = false;
  expect(await editor.flush()).toBe(false);
  expect(editor.snapshot()).toMatchObject({ content: edited, status: "error" });
  expect(values.size).toBe(1);
});
