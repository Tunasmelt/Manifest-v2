import { expect, it, vi } from "vitest";
import { createEditorPool, createNeonEditorHandler } from "../../functions/neon/editor";

const documentId = "0745d540-31c4-437b-9f15-a64b31a4777f";

async function send(body: object) {
  const pool = createEditorPool("postgresql://127.0.0.1:1/editor-test");
  const connect = vi.spyOn(pool, "connect");
  const query = vi.spyOn(pool, "query");
  const editor = createNeonEditorHandler(pool, async () => ({ uid: "author" }));
  try {
    const response = await editor(new Request("http://localhost/editor", {
      method: "POST",
      headers: { authorization: "Bearer test-token", "content-type": "application/json" },
      body: JSON.stringify(body),
    }));
    return { status: response.status, payload: await response.json(), touched: connect.mock.calls.length + query.mock.calls.length };
  } finally {
    await pool.end();
  }
}

it("trayRemove rejects a missing photo path before querying Postgres", async () => {
  const result = await send({ kind: "trayRemove", documentId });
  expect(result.status).toBe(400);
  expect(result.payload).toEqual({ error: "Invalid photo.", kind: "invalid" });
  expect(result.touched).toBe(0);
});
