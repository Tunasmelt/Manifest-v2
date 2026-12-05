import type { Pool } from "pg";
import { describe, expect, it } from "vitest";
import { getCollection, listFollowingFeed, readProfile, searchExplore, setFollow } from "../../functions/neon/discovery";

// Input checks run before any query, so an unusable pool proves nothing reached the database.
const pool = { connect: () => { throw new Error("no database"); }, query: () => { throw new Error("no database"); } } as unknown as Pool;

describe("functions/neon/discovery input checks", () => {
  it("answers a search with no words with an empty page", async () => {
    await expect(searchExplore(pool, "  !!! ", { pageSize: 10 })).resolves.toEqual({ items: [], nextCursor: null });
    await expect(searchExplore(pool, "", { pageSize: 10 })).resolves.toEqual({ items: [], nextCursor: null });
  });

  it("refuses a self-follow as invalid and a signed-out follow or feed as forbidden", async () => {
    await expect(setFollow(pool, "u1", "u1", true)).rejects.toMatchObject({ kind: "invalid" });
    await expect(setFollow(pool, null, "u1", true)).rejects.toMatchObject({ kind: "forbidden" });
    await expect(setFollow(pool, "u1", "u2", "yes" as never)).rejects.toMatchObject({ kind: "invalid" });
    await expect(listFollowingFeed(pool, null, 10)).rejects.toMatchObject({ kind: "forbidden" });
  });

  it("answers a malformed collection slug or username as not found", async () => {
    await expect(getCollection(pool, "Not A Slug!")).rejects.toMatchObject({ kind: "not-found" });
    await expect(readProfile(pool, 42 as never)).rejects.toMatchObject({ kind: "not-found" });
  });
});
