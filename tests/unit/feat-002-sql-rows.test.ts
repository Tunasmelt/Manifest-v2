import { describe, expect, it, vi } from "vitest";
import { DbError, readRow, readRows, writeRow } from "@manifest/db/sql";

const Named = {
  safeParse(input: unknown) {
    const row = input as { name?: unknown } | null;
    return row && typeof row.name === "string" && row.name.length > 0
      ? { success: true as const, data: { name: row.name } }
      : { success: false as const, error: { message: "bad name" } };
  },
};

const clientWith = (rows: unknown[]) => ({ query: vi.fn(async () => ({ rows })) });

describe("rows", () => {
  it("readRow returns the validated first row", async () => {
    const client = clientWith([{ name: "a" }, { name: "b" }]);
    expect(await readRow(client as never, Named, "select", [1])).toEqual({ name: "a" });
    expect(client.query).toHaveBeenCalledWith("select", [1]);
  });

  it("readRow throws not-found when no row", async () => {
    await expect(readRow(clientWith([]) as never, Named, "select", [])).rejects.toMatchObject({ kind: "not-found" });
  });

  it("readRows validates every row", async () => {
    expect(await readRows(clientWith([{ name: "a" }]) as never, Named, "s", [])).toEqual([{ name: "a" }]);
    const bad = await readRows(clientWith([{ name: "a" }, { name: "" }]) as never, Named, "s", []).catch((e) => e);
    expect(bad).toBeInstanceOf(DbError);
    expect(bad).toMatchObject({ kind: "invalid" });
  });

  it("query failures become DbError", async () => {
    const client = { query: vi.fn(async () => { throw Object.assign(new Error("dup"), { code: "23505" }); }) };
    await expect(readRows(client as never, Named, "s", [])).rejects.toMatchObject({ kind: "conflict" });
  });

  it("writeRow validates input before the statement and returns the validated row", async () => {
    const client = clientWith([{ name: "saved" }]);
    const statement = vi.fn((data: { name: string }) => ({ text: "insert", values: [data.name] }));
    expect(await writeRow(client as never, Named, { name: "x" }, statement)).toEqual({ name: "saved" });
    expect(client.query).toHaveBeenCalledWith("insert", ["x"]);

    const rejected = await writeRow(client as never, Named, { name: "" }, statement).catch((e) => e);
    expect(rejected).toMatchObject({ kind: "invalid" });
    expect(statement).toHaveBeenCalledTimes(1);
  });
});
