import { expect, it, vi } from "vitest";
import { createEditorPool, createNeonEditorHandler } from "../../functions/neon/editor";

it("rejects a malformed document revision before querying Postgres", async () => {
  const pool = createEditorPool("postgresql://127.0.0.1:1/editor-test");
  const connect = vi.spyOn(pool, "connect");
  const editor = createNeonEditorHandler(pool, async () => ({ uid: "author" }));

  try {
    const response = await editor(new Request("http://localhost/editor", {
      method: "POST",
      headers: { authorization: "Bearer test-token", "content-type": "application/json" },
      body: JSON.stringify({
        kind: "deleteDocument",
        documentId: "0745d540-31c4-437b-9f15-a64b31a4777f",
        expectedUpdatedAt: "invalid-revision",
      }),
    }));
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "Invalid document revision.", kind: "invalid" });
    expect(connect).not.toHaveBeenCalled();
  } finally {
    await pool.end();
  }
});
