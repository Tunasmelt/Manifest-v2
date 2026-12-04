import { expect, it, vi } from "vitest";
import { createEditorPool, createNeonEditorHandler } from "../../functions/neon/editor";

it("rejects duplicate page IDs before querying Postgres", async () => {
  const pool = createEditorPool("postgresql://127.0.0.1:1/editor-test");
  const connect = vi.spyOn(pool, "connect");
  const editor = createNeonEditorHandler(pool, async () => ({ uid: "author" }));
  const pageId = "1e1524ff-77e3-4c4b-8821-574ff29dd984";

  try {
    const response = await editor(new Request("http://localhost/editor", {
      method: "POST",
      headers: { authorization: "Bearer test-token", "content-type": "application/json" },
      body: JSON.stringify({
        kind: "reorder", documentId: "0745d540-31c4-437b-9f15-a64b31a4777f",
        pageIds: [pageId, pageId.toUpperCase()],
      }),
    }));
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "Invalid page order.", kind: "invalid" });
    expect(connect).not.toHaveBeenCalled();
  } finally {
    await pool.end();
  }
});
