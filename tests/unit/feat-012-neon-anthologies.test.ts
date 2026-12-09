import type { Pool } from "pg";
import { describe, expect, it } from "vitest";
import {
  addAnthologyEntry, anthologyCommand, createAnthology, readAnthology, reorderAnthologyEntries, setAnthologyState,
  updateAnthologyEntry,
} from "../../functions/neon/anthologies";
import { anthologyAnswer } from "../../packages/db/src/anthologies";

// Input checks run before any query, so an unusable pool proves nothing reached the database.
const pool = { connect: () => { throw new Error("no database"); }, query: () => { throw new Error("no database"); } } as unknown as Pool;
const id = "7d0f5a0e-2f39-4f5e-9b1e-3c2b8f0a6d11";

describe("functions/neon/anthologies input checks", () => {
  it("refuses a create without a uid as forbidden and a bad title as invalid", async () => {
    await expect(createAnthology(pool, null, { title: "A volume" })).rejects.toMatchObject({ kind: "forbidden" });
    await expect(createAnthology(pool, "", { title: "A volume" })).rejects.toMatchObject({ kind: "forbidden" });
    await expect(createAnthology(pool, "u1", { title: "  " })).rejects.toMatchObject({ kind: "invalid" });
    await expect(createAnthology(pool, "u1", { title: "x".repeat(121) })).rejects.toMatchObject({ kind: "invalid" });
    await expect(createAnthology(pool, "u1", { title: "A volume", tagline: "t".repeat(301) })).rejects.toMatchObject({ kind: "invalid" });
  });

  it("refuses bad entries, reorders and states as invalid, and a malformed anthology ID as not found", async () => {
    await expect(reorderAnthologyEntries(pool, "u1", id, "nope")).rejects.toMatchObject({ kind: "invalid" });
    await expect(reorderAnthologyEntries(pool, "u1", id, ["nope"])).rejects.toMatchObject({ kind: "invalid" });
    await expect(updateAnthologyEntry(pool, "u1", id, id, { chapterTitle: "x".repeat(121), chapterNote: null }))
      .rejects.toMatchObject({ kind: "invalid" });
    await expect(updateAnthologyEntry(pool, "u1", id, id, { chapterTitle: null, chapterNote: "x".repeat(501) }))
      .rejects.toMatchObject({ kind: "invalid" });
    await expect(addAnthologyEntry(pool, "u1", id, id, -1)).rejects.toMatchObject({ kind: "invalid" });
    await expect(setAnthologyState(pool, "u1", id, "published")).rejects.toMatchObject({ kind: "invalid" });
    await expect(readAnthology(pool, "nope")).rejects.toMatchObject({ kind: "not-found" });
    await expect(anthologyCommand(pool, "u1", { kind: "nope" })).rejects.toMatchObject({ kind: "invalid" });
  });
});

describe("anthologyAnswer", () => {
  it("reads data and maps statuses to DbError kinds", async () => {
    await expect(anthologyAnswer(Response.json({ data: null }))).resolves.toBeNull();
    await expect(anthologyAnswer(Response.json({ error: "x" }, { status: 401 }))).rejects.toMatchObject({ kind: "forbidden" });
    await expect(anthologyAnswer(Response.json({ error: "x" }, { status: 409 }))).rejects.toMatchObject({ kind: "conflict" });
    await expect(anthologyAnswer(Response.json({ error: "x" }, { status: 404 }))).rejects.toMatchObject({ kind: "not-found" });
  });
});
