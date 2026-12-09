import { describe, expect, it, vi } from "vitest";
import { pageRows } from "@manifest/db/sql";

const Row = {
  safeParse: (input: unknown) => ({ success: true as const, data: input as { id: string; created_at: Date } }),
};

const row = (id: string, ms: number) => ({ id, created_at: new Date(ms) });

describe("pageRows", () => {
  it("wraps the select, binds cursor after caller values and fetches one extra row", async () => {
    const query = vi.fn(async () => ({ rows: [row("b", 2000), row("a", 1000), row("z", 500)] }));
    const page = await pageRows({ query } as never, Row, {
      text: "select * from t where owner = $1", values: ["me"], pageSize: 2,
      cursor: { createdAt: "1970-01-01T00:00:03.000Z", id: "c" },
    });
    const [text, values] = query.mock.calls[0] as unknown as [string, unknown[]];
    expect(text).toContain("select * from t where owner = $1");
    expect(text).toContain("$2");
    expect(text).toContain("$3");
    expect(text).toMatch(/order by .*desc.*desc/i);
    expect(values).toEqual(["me", "1970-01-01T00:00:03.000Z", "c", 3]);
    expect(page.items.map((item) => item.id)).toEqual(["b", "a"]);
    expect(page.nextCursor).toEqual({ createdAt: "1970-01-01T00:00:01.000Z", id: "a" });
  });

  it("returns a null cursor on the last page and no cursor filter without a cursor", async () => {
    const query = vi.fn(async () => ({ rows: [row("a", 1000)] }));
    const page = await pageRows({ query } as never, Row, { text: "select * from t", values: [], pageSize: 2 });
    expect((query.mock.calls[0] as unknown as [string, unknown[]])[1]).toEqual([3]);
    expect(page).toEqual({ items: [row("a", 1000)], nextCursor: null });
  });

  it("rejects a non-positive page size as invalid", async () => {
    const query = vi.fn();
    await expect(pageRows({ query } as never, Row, { text: "select 1", values: [], pageSize: 0 }))
      .rejects.toMatchObject({ kind: "invalid" });
    expect(query).not.toHaveBeenCalled();
  });
});
