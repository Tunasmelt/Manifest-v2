// FEAT-013 writing sessions, studio, dashboard and author home on Postgres (ADR-008, Phase 8 step 14).
// Counts come from count(*) in SQL, never from fetching every record. Imports no Firebase module.
import type { Pool } from "pg";
import { DbError } from "../../packages/db/src/errors";
import type { ContentState, Document } from "../../packages/types/src/document";
import { ownRecordAccess } from "./access";
import { documentFromRow, DOCUMENT_FIELDS, type DocumentRow } from "./sharing";

export interface WritingSession {
  date: string;
  wordCount: number;
}

export type StudioDocument = Document & {
  highlightCount: number;
  bookmarkCount: number;
  commentCount: number;
  pollVoteCount: number;
};

export type StudioGroups = Record<"private" | "draft" | "scheduled" | "public", StudioDocument[]>;

export interface DashboardData {
  documents: StudioDocument[];
  totals: { highlights: number; bookmarks: number; comments: number };
}

export interface ArchiveDocument {
  id: string;
  title: string;
  format: Document["format"];
  content_state: ContentState;
  word_count: number;
  created_at: string;
}

export interface AuthorHome {
  sessions: WritingSession[];
  counts: { total: number; public: number };
  archive: ArchiveDocument[];
}

type CountRow = DocumentRow & {
  highlight_count: number;
  bookmark_count: number;
  comment_count: number;
  poll_vote_count: number;
};

const ARCHIVE_AGE_DAYS = 7;
const ARCHIVE_LIMIT = 60;

function signedInUid(uid: string | null | undefined): string {
  if (typeof uid !== "string" || !uid) throw new DbError("Sign in to view your writing.", "forbidden");
  return uid;
}

/** The writer's sessions, oldest date first. */
export async function listWritingSessions(pool: Pool, uid: string | null): Promise<WritingSession[]> {
  const user = signedInUid(uid);
  const { rows } = await pool.query<{ date: string; word_count: number }>(
    `select to_char(date, 'YYYY-MM-DD') as date, word_count from manifest_editor.writing_sessions
     where user_id = $1 order by date`, [user],
  );
  return rows.map((row) => ({ date: row.date, wordCount: Number(row.word_count) }));
}

/** The author's documents, newest `updatedAt` first, with reader counts and the draft token for drafts. */
export async function listStudioDocuments(pool: Pool, uid: string | null): Promise<StudioDocument[]> {
  const user = signedInUid(uid);
  const { rows } = await pool.query<CountRow>(
    `select d.id as document_id, ${DOCUMENT_FIELDS},
       (select count(*)::int from manifest_editor.highlights h where h.document_id = d.id) as highlight_count,
       (select count(*)::int from manifest_editor.bookmarks b where b.document_id = d.id) as bookmark_count,
       (select count(*)::int from manifest_editor.comments c where c.document_id = d.id) as comment_count,
       (select count(*)::int from manifest_editor.poll_votes v join manifest_editor.polls p on p.id = v.poll_id
         where p.document_id = d.id) as poll_vote_count
     from manifest_editor.documents d
     where d.owner_id = $1
     order by d.updated_at desc, d.id desc`, [user],
  );
  return rows.filter((row) => ownRecordAccess(row.owner_id, user).ok).map((row) => {
    const document = documentFromRow(row);
    const draftToken = row.stored?.draft_token;
    return {
      ...document,
      ...(document.contentState === "draft" && typeof draftToken === "string" && { draftToken }),
      highlightCount: Number(row.highlight_count), bookmarkCount: Number(row.bookmark_count),
      commentCount: Number(row.comment_count), pollVoteCount: Number(row.poll_vote_count),
    };
  });
}

export function groupStudio(documents: StudioDocument[]): StudioGroups {
  const groups: StudioGroups = { private: [], draft: [], scheduled: [], public: [] };
  for (const document of documents) {
    const group = document.contentState === "draft" && document.scheduledPublishAt ? "scheduled" : document.contentState;
    groups[group].push(document);
  }
  return groups;
}

export async function readStudio(pool: Pool, uid: string | null): Promise<StudioGroups> {
  return groupStudio(await listStudioDocuments(pool, uid));
}

export function dashboardTotals(documents: StudioDocument[]): DashboardData["totals"] {
  return documents.reduce((total, document) => ({
    highlights: total.highlights + document.highlightCount,
    bookmarks: total.bookmarks + document.bookmarkCount,
    comments: total.comments + document.commentCount,
  }), { highlights: 0, bookmarks: 0, comments: 0 });
}

export async function readDashboard(pool: Pool, uid: string | null): Promise<DashboardData> {
  const documents = await listStudioDocuments(pool, uid);
  return { documents, totals: dashboardTotals(documents) };
}

/** Sessions, document counts and the archive: documents created more than 7 days ago, newest first, at most 60. */
export async function readAuthorHome(pool: Pool, uid: string | null): Promise<AuthorHome> {
  const user = signedInUid(uid);
  const [sessions, counts, archive] = await Promise.all([
    listWritingSessions(pool, user),
    pool.query<{ total: number; public: number }>(
      `select count(*)::int as total, count(*) filter (where d.content_state = 'public')::int as public
       from manifest_editor.documents d where d.owner_id = $1`, [user],
    ),
    pool.query<DocumentRow>(
      `select d.id as document_id, ${DOCUMENT_FIELDS} from manifest_editor.documents d
       where d.owner_id = $1 and d.created_at < now() - make_interval(days => $2)
       order by d.created_at desc, d.id desc limit $3`, [user, ARCHIVE_AGE_DAYS, ARCHIVE_LIMIT],
    ),
  ]);
  const count = counts.rows[0];
  return {
    sessions,
    counts: { total: Number(count?.total ?? 0), public: Number(count?.public ?? 0) },
    archive: archive.rows.filter((row) => ownRecordAccess(row.owner_id, user).ok).map((row) => {
      const document = documentFromRow(row);
      return {
        id: document.id, title: document.title, format: document.format, content_state: document.contentState,
        word_count: document.wordCount, created_at: document.createdAt,
      };
    }),
  };
}
