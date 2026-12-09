import { expect, it } from "vitest";
import { createEditorPool, createNeonEditorHandler } from "../../functions/neon/editor";

it("reads only a Bearer token and answers 401 to any other scheme, including Manifest-Web", async () => {
  const pool = createEditorPool("postgresql://127.0.0.1:1/editor-test");
  const seen: string[] = [];
  const handler = createNeonEditorHandler(pool, async (token) => {
    seen.push(token);
    if (token !== "good") throw new Error("The access token is not valid.");
    return { uid: "author" };
  });

  async function status(authorization?: string) {
    const headers = new Headers();
    if (authorization) headers.set("authorization", authorization);
    const request = new Request("http://localhost/editor", { method: "POST", headers, body: '{"kind":"invalid"}' });
    return (await handler(request)).status;
  }

  try {
    expect(await status("Manifest-Web e30.c2ln")).toBe(401);
    expect(await status("Basic Z29vZA==")).toBe(401);
    expect(await status()).toBe(401);
    expect(await status("Bearer bad")).toBe(401);
    expect(await status("Bearer good")).toBe(400);
    expect(seen).toEqual(["bad", "good"]);
  } finally {
    await pool.end();
  }
});
