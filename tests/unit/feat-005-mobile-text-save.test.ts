import { expect, it } from "vitest";
import type { CanvasContent } from "@manifest/types";
import { buildPageContent, getPageText } from "../../apps/mobile/lib/editor-drafts";

it("a mobile text save keeps the page's image, quote and highlight blocks unchanged", () => {
  const image = { id: "img", type: "image", x: 25, y: 25, width: 50, height: 40, storagePath: "documents/d/img.png" };
  const quote = { id: "q", type: "quote", x: 10, y: 10, width: 80, content: "{\"type\":\"doc\",\"content\":[]}" };
  const highlight = { id: "h", type: "highlight", x: 10, y: 70, width: 80, content: "{\"type\":\"doc\",\"content\":[]}", color: "gold" };
  const text = { id: "t", type: "text", x: 5, y: 5, width: 90, content: "{\"type\":\"doc\",\"content\":[]}", alignment: "left" };
  const content = { blocks: [image, text, quote, highlight] } as unknown as CanvasContent;

  const saved = buildPageContent(content, "New words");

  expect(saved.blocks.map(({ id }) => id)).toEqual(["img", "t", "q", "h"]);
  expect(saved.blocks.filter(({ type }) => type !== "text")).toEqual([image, quote, highlight]);
  expect(getPageText(saved)).toBe("New words");
});
