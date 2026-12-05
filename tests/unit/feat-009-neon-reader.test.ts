import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { describe, expect, it } from "vitest";
import { saveHighlight, saveReadingProgress, setDocumentBookmark } from "../../functions/neon/reader";

// Input checks run before any query, so an unusable pool proves nothing reached the database.
const pool = { connect: () => { throw new Error("no database"); }, query: () => { throw new Error("no database"); } } as unknown as Pool;
const documentId = randomUUID();
const input = {
  documentId, pageId: randomUUID(), blockId: "b", quote: "gate", startOffset: 4, endOffset: 8, color: "green" as const,
};

describe("functions/neon/reader input checks", () => {
  it("rejects a signed-out reader as forbidden", async () => {
    await expect(saveHighlight(pool, null, input)).rejects.toMatchObject({ kind: "forbidden" });
    await expect(setDocumentBookmark(pool, "", documentId, true)).rejects.toMatchObject({ kind: "forbidden" });
  });

  it("rejects an empty quote, mismatched offsets and a bad colour as invalid", async () => {
    await expect(saveHighlight(pool, "u", { ...input, quote: "", endOffset: 4 })).rejects.toMatchObject({ kind: "invalid" });
    await expect(saveHighlight(pool, "u", { ...input, endOffset: 9 })).rejects.toMatchObject({ kind: "invalid" });
    await expect(saveHighlight(pool, "u", { ...input, color: "red" as never })).rejects.toMatchObject({ kind: "invalid" });
  });

  it("rejects a page number below 1 and a bookmark state that is not boolean", async () => {
    await expect(saveReadingProgress(pool, "u", documentId, 0)).rejects.toMatchObject({ kind: "invalid" });
    await expect(setDocumentBookmark(pool, "u", documentId, "yes" as never)).rejects.toMatchObject({ kind: "invalid" });
  });
});
