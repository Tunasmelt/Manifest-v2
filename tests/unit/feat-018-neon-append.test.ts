import { expect, it, vi } from "vitest";
import { createEditorPool, createNeonEditorHandler } from "../../functions/neon/editor";

it("rejects an invalid document ID in the append command", async () => {
  const pool = createEditorPool("postgresql://127.0.0.1:1/editor-test");
  vi.spyOn(pool, "query").mockResolvedValue({
    rows: [{ id: "author", username: "writer", display_name: "Writer", created_at: new Date() }],
  } as never);
  const editor = createNeonEditorHandler(pool, async () => ({ uid: "author" }));

  try {
    const response = await editor(new Request("http://localhost/editor", {
      method: "POST",
      headers: { authorization: "Bearer test-token" },
      body: JSON.stringify({ kind: "append", documentId: "invalid-id" }),
    }));
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "Invalid document ID.", kind: "invalid" });
  } finally {
    await pool.end();
  }
});
