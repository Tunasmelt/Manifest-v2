import { describe, expect, it, vi } from "vitest";
import { createPool, DbError, withTransaction } from "@manifest/db/sql";

function fakePool(failOn?: string) {
  const calls: string[] = [];
  const client = {
    query: vi.fn(async (text: string) => {
      calls.push(text);
      if (text === failOn) throw new Error(`${text} failed`);
      return { rows: [] };
    }),
    release: vi.fn(),
  };
  return { pool: { connect: vi.fn(async () => client) }, client, calls };
}

describe("pool", () => {
  it("createPool bounds size and timeout by default", async () => {
    const pool = createPool("postgresql://u:p@127.0.0.1:1/db");
    expect(pool.options.max).toBe(5);
    expect(pool.options.connectionTimeoutMillis).toBe(5000);
    await pool.end();
  });

  it("withTransaction commits on success", async () => {
    const { pool, client, calls } = fakePool();
    expect(await withTransaction(pool as never, async () => "ok")).toBe("ok");
    expect(calls).toEqual(["begin", "commit"]);
    expect(client.release).toHaveBeenCalledWith();
  });

  it("withTransaction rolls back and throws a DbError", async () => {
    const { pool, calls } = fakePool();
    const error = await withTransaction(pool as never, async () => { throw new Error("nope"); }).catch((e) => e);
    expect(error).toBeInstanceOf(DbError);
    expect(error.message).toBe("nope");
    expect(calls).toEqual(["begin", "rollback"]);
  });

  it("withTransaction discards the client when rollback fails", async () => {
    const { pool, client } = fakePool("rollback");
    await withTransaction(pool as never, async () => { throw new Error("nope"); }).catch(() => undefined);
    expect(client.release).toHaveBeenCalledWith(true);
  });
});
