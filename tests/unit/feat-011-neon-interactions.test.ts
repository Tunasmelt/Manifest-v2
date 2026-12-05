import type { Pool } from "pg";
import { describe, expect, it } from "vitest";
import {
  addComment, createPoll, deleteComment, interactionCommand, listComments, setPollVote,
} from "../../functions/neon/interactions";
import { interactionAnswer } from "../../packages/db/src/interactions";

// Input checks run before any query, so an unusable pool proves nothing reached the database.
const pool = { connect: () => { throw new Error("no database"); }, query: () => { throw new Error("no database"); } } as unknown as Pool;
const id = "7d0f5a0e-2f39-4f5e-9b1e-3c2b8f0a6d11";

describe("functions/neon/interactions input checks", () => {
  it("refuses writes without a uid as forbidden", async () => {
    const at = { documentId: id, pageId: id, blockId: "b", body: "Hi" };
    await expect(addComment(pool, null, at)).rejects.toMatchObject({ kind: "forbidden" });
    await expect(addComment(pool, "", at)).rejects.toMatchObject({ kind: "forbidden" });
    await expect(deleteComment(pool, null, id, id)).rejects.toMatchObject({ kind: "forbidden" });
    await expect(createPoll(pool, null, { documentId: id, afterPageIndex: 0, question: "Q", options: ["a", "b"] }))
      .rejects.toMatchObject({ kind: "forbidden" });
    await expect(setPollVote(pool, null, { documentId: id, pollId: id, optionId: id })).rejects.toMatchObject({ kind: "forbidden" });
  });

  it("refuses an empty or long comment body and bad poll input as invalid", async () => {
    const at = { documentId: id, pageId: id, blockId: "b" };
    await expect(addComment(pool, "u1", { ...at, body: "   " })).rejects.toMatchObject({ kind: "invalid" });
    await expect(addComment(pool, "u1", { ...at, body: "x".repeat(501) })).rejects.toMatchObject({ kind: "invalid" });
    const poll = { documentId: id, afterPageIndex: 0, question: "Q", options: ["a", "b"] };
    await expect(createPoll(pool, "u1", { ...poll, options: ["a"] })).rejects.toMatchObject({ kind: "invalid" });
    await expect(createPoll(pool, "u1", { ...poll, options: ["a", "b", "c", "d", "e", "f", "g"] })).rejects.toMatchObject({ kind: "invalid" });
    await expect(createPoll(pool, "u1", { ...poll, question: "q".repeat(301) })).rejects.toMatchObject({ kind: "invalid" });
    await expect(createPoll(pool, "u1", { ...poll, options: ["a", "b".repeat(101)] })).rejects.toMatchObject({ kind: "invalid" });
    await expect(createPoll(pool, "u1", { ...poll, afterPageIndex: -1 })).rejects.toMatchObject({ kind: "invalid" });
    await expect(setPollVote(pool, "u1", { documentId: id, pollId: id, optionId: "not-an-option" }))
      .rejects.toMatchObject({ kind: "invalid" });
  });

  it("answers a malformed document ID as not found and an unknown command as invalid", async () => {
    await expect(listComments(pool, "nope", id)).rejects.toMatchObject({ kind: "not-found" });
    await expect(interactionCommand(pool, null, { kind: "nope" })).rejects.toMatchObject({ kind: "invalid" });
  });
});

describe("interactionAnswer", () => {
  it("reads data and maps statuses to DbError kinds", async () => {
    await expect(interactionAnswer(Response.json({ data: null }))).resolves.toBeNull();
    await expect(interactionAnswer(Response.json({ error: "x" }, { status: 401 }))).rejects.toMatchObject({ kind: "forbidden" });
    await expect(interactionAnswer(Response.json({ error: "x" }, { status: 400 }))).rejects.toMatchObject({ kind: "invalid" });
    await expect(interactionAnswer(Response.json({ error: "x" }, { status: 404 }))).rejects.toMatchObject({ kind: "not-found" });
  });
});
