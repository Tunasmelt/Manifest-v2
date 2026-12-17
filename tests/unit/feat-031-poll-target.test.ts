import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { expect, it } from "vitest";
import { createPoll } from "../../functions/neon/interactions";

it("rejects a malformed optional poll page ID before looking up a document", async () => {
  const pool = new Pool({ connectionString: "postgresql://manifest_test:manifest_test@127.0.0.1:55417/manifest_feat031_test" });
  try {
    await expect(createPoll(pool, "local-author", {
      documentId: randomUUID(), afterPageIndex: 0, afterPageId: "not-a-page-id",
      question: "Choose a path", options: ["River", "Forest"],
    } as Parameters<typeof createPoll>[2])).rejects.toMatchObject({ kind: "invalid" });
  } finally { await pool.end(); }
});
