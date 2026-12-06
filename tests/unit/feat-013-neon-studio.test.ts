import type { Pool } from "pg";
import { describe, expect, it } from "vitest";
import {
  dashboardTotals, groupStudio, listStudioDocuments, listWritingSessions, readAuthorHome, readDashboard, readStudio,
  type StudioDocument,
} from "../../functions/neon/studio";

// The uid check runs before any query, so an unusable pool proves nothing reached the database.
const unusable = { query: () => { throw new Error("no database"); } } as unknown as Pool;

describe("functions/neon/studio", () => {
  it("refuses a null or empty uid as forbidden", async () => {
    for (const uid of [null, ""]) {
      await expect(listWritingSessions(unusable, uid)).rejects.toMatchObject({ kind: "forbidden" });
      await expect(listStudioDocuments(unusable, uid)).rejects.toMatchObject({ kind: "forbidden" });
      await expect(readStudio(unusable, uid)).rejects.toMatchObject({ kind: "forbidden" });
      await expect(readDashboard(unusable, uid)).rejects.toMatchObject({ kind: "forbidden" });
      await expect(readAuthorHome(unusable, uid)).rejects.toMatchObject({ kind: "forbidden" });
    }
  });

  const doc = (id: string, contentState: StudioDocument["contentState"], extra: Partial<StudioDocument> = {}) =>
    ({ id, contentState, highlightCount: 0, bookmarkCount: 0, commentCount: 0, pollVoteCount: 0, ...extra }) as StudioDocument;

  it("groups a scheduled draft only under scheduled, keeping order", () => {
    const groups = groupStudio([
      doc("a", "private"), doc("b", "draft", { scheduledPublishAt: "2026-12-10T00:00:00.000Z" }),
      doc("c", "draft"), doc("d", "public"), doc("e", "private"),
    ]);
    expect({
      private: groups.private.map(({ id }) => id), draft: groups.draft.map(({ id }) => id),
      scheduled: groups.scheduled.map(({ id }) => id), public: groups.public.map(({ id }) => id),
    }).toEqual({ private: ["a", "e"], draft: ["c"], scheduled: ["b"], public: ["d"] });
  });

  it("sums dashboard totals from the per-document counts, zero for none", () => {
    expect(dashboardTotals([])).toEqual({ highlights: 0, bookmarks: 0, comments: 0 });
    expect(dashboardTotals([
      doc("a", "public", { highlightCount: 2, bookmarkCount: 1, commentCount: 3, pollVoteCount: 9 }),
      doc("b", "public", { highlightCount: 1, bookmarkCount: 2, commentCount: 1 }),
    ])).toEqual({ highlights: 3, bookmarks: 3, comments: 4 });
  });

  it("reads sessions as date strings and owner documents with counts and the draft token only for drafts", async () => {
    const at = new Date("2026-12-01T10:00:00.000Z");
    const row = (id: string, state: string, draftToken: string | null) => ({
      document_id: id, owner_id: "u1", title: "T", format: "portrait", typography_preset: "journal",
      word_count: 4, page_count: 1, read_time_minutes: 1, document_created_at: at, document_updated_at: at,
      stored: { content_state: state, draft_token: draftToken },
      highlight_count: 2, bookmark_count: 1, comment_count: 3, poll_vote_count: 0,
    });
    const queries: string[] = [];
    const pool = {
      query: async (sql: string) => {
        queries.push(sql);
        if (sql.includes("writing_sessions")) return { rows: [{ date: "2026-12-01", word_count: 4 }] };
        return { rows: [row("d1", "draft", "tok"), row("p1", "private", "old")] };
      },
    } as unknown as Pool;
    expect(await listWritingSessions(pool, "u1")).toEqual([{ date: "2026-12-01", wordCount: 4 }]);
    const [draft, hidden] = await listStudioDocuments(pool, "u1");
    expect(draft).toMatchObject({ id: "d1", draftToken: "tok", highlightCount: 2, bookmarkCount: 1, commentCount: 3 });
    expect(hidden).not.toHaveProperty("draftToken");
    expect(queries.join("\n")).toMatch(/count\(\*\)/);
  });
});
