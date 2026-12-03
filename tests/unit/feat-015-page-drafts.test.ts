import { expect, it } from "vitest";
import { pageDraftStatus, type PageDraft } from "../../apps/web/lib/editor-drafts";

it("recognizes the saved page when Firebase returns the same block fields in a different order", () => {
  const draft: PageDraft = {
    id: "00000000-0000-4000-8000-000000000150",
    baseUpdatedAt: "2026-01-01T00:00:00.000Z",
    content: { blocks: [{ type: "text", id: "body", x: 10, y: 10, width: 80, content: "Draft", alignment: "left" }] },
  };
  const serverPage = {
    updatedAt: "2026-01-02T00:00:00.000Z",
    content: { blocks: [{ alignment: "left", content: "Draft", width: 80, y: 10, x: 10, id: "body", type: "text" }] },
  } as const;

  expect(pageDraftStatus(draft, {
    updatedAt: serverPage.updatedAt,
    content: { blocks: [...serverPage.content.blocks] },
  })).toBe("saved");
});
