import { expect, it, vi } from "vitest";
import { createEditorPool, createNeonEditorHandler } from "../../functions/neon/editor";
import { createScheduledPublishHandler, transitionDocument } from "../../functions/neon/publish";

const documentId = "0745d540-31c4-437b-9f15-a64b31a4777f";

it("rejects a mood on a non-public transition before querying Postgres", async () => {
  const pool = createEditorPool("postgresql://127.0.0.1:1/editor-test");
  const connect = vi.spyOn(pool, "connect");
  try {
    await expect(transitionDocument(pool, "author", documentId, "draft", new Date(), "hopeful"))
      .rejects.toMatchObject({ name: "DbError", kind: "invalid" });
    expect(connect).not.toHaveBeenCalled();
  } finally {
    await pool.end();
  }
});

it("answers a schedulePublish command with an invalid time as 400 before querying Postgres", async () => {
  const pool = createEditorPool("postgresql://127.0.0.1:1/editor-test");
  const connect = vi.spyOn(pool, "connect");
  const editor = createNeonEditorHandler(pool, async () => ({ uid: "author" }));
  try {
    const response = await editor(new Request("http://localhost/editor", {
      method: "POST",
      headers: { authorization: "Bearer test-token", "content-type": "application/json" },
      body: JSON.stringify({ kind: "schedulePublish", documentId, publishAt: "tomorrow" }),
    }));
    expect(response.status).toBe(400);
    expect(connect).not.toHaveBeenCalled();
  } finally {
    await pool.end();
  }
});

it("the scheduled publish handler answers the count of published drafts", async () => {
  const pool = createEditorPool("postgresql://127.0.0.1:1/editor-test");
  const query = vi.spyOn(pool, "query").mockResolvedValue({ rowCount: 3 } as never);
  try {
    const response = await createScheduledPublishHandler(pool)(new Request("http://localhost/publish"));
    expect(await response.json()).toEqual({ data: { published: 3 } });
    expect(query).toHaveBeenCalledOnce();
  } finally {
    await pool.end();
  }
});
