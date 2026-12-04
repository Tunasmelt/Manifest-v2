import { expect, it, vi } from "vitest";
import { createEditorPool, createNeonEditorHandler } from "../../functions/neon/editor";

it.each([
  { updatedAt: "2025-01-01T00:00:00.000Z", id: "invalid" },
  { updatedAt: "0000-01-01T00:00:00.000Z", id: "0745d540-31c4-437b-9f15-a64b31a4777f" },
])("rejects malformed document list cursor $updatedAt $id before querying Postgres", async (cursor) => {
  const pool = createEditorPool("postgresql://127.0.0.1:1/editor-test");
  const query = vi.spyOn(pool, "query");
  const editor = createNeonEditorHandler(pool, async () => ({ uid: "author" }));

  try {
    const response = await editor(new Request("http://localhost/editor", {
      method: "POST",
      headers: { authorization: "Bearer test-token", "content-type": "application/json" },
      body: JSON.stringify({ kind: "list", cursor }),
    }));
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "Invalid document list cursor.", kind: "invalid" });
    expect(query).not.toHaveBeenCalled();
  } finally {
    await pool.end();
  }
});
