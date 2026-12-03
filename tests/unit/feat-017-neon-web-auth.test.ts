import { createHmac, randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { createEditorPool, createNeonEditorHandler } from "../../functions/neon/editor";

it("accepts only authentic, unexpired, short-lived editor assertions from the web server", async () => {
  const secret = randomBytes(32).toString("hex");
  const pool = createEditorPool("postgresql://127.0.0.1:1/editor-test");
  const handler = createNeonEditorHandler(pool, async () => { throw new Error("Unexpected Firebase verification"); }, secret);
  const now = Math.floor(Date.now() / 1000);

  function signed(exp: number) {
    const payload = Buffer.from(JSON.stringify({ uid: "author", exp })).toString("base64url");
    const signature = createHmac("sha256", secret).update(payload).digest("base64url");
    return `${payload}.${signature}`;
  }

  async function status(assertion: string) {
    const request = new Request("http://localhost/editor", {
      method: "POST", headers: { authorization: `Manifest-Web ${assertion}` }, body: '{"kind":"invalid"}',
    });
    return (await handler(request)).status;
  }

  try {
    const valid = signed(now + 30);
    const tampered = Buffer.from(JSON.stringify({ uid: "someone-else", exp: now + 30 })).toString("base64url");
    expect(await status(`${tampered}.${valid.split(".")[1]}`)).toBe(401);
    expect(await status(signed(now - 1))).toBe(401);
    expect(await status(signed(now + 120))).toBe(401);
    expect(await status(valid)).toBe(400);
  } finally {
    await pool.end();
  }
});
