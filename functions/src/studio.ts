import type { Firestore } from "firebase-admin/firestore";
import { DbError } from "../../packages/db/src/errors";
import { DocumentSchema, type Document } from "../../packages/types/src/document";

export type StudioGroups = Record<"private" | "draft" | "scheduled" | "public", Document[]>;
export interface DashboardData {
  documents: Document[];
  totals: { highlights: number; bookmarks: number; comments: number };
}

export async function listStudioDocuments(db: Firestore, uid: string): Promise<Document[]> {
  if (!uid || uid.includes("/")) throw new DbError("Sign in to view your documents.", "forbidden");
  const rows = await db.collection("documents").where("ownerId", "==", uid).orderBy("updatedAt", "desc").get();
  return rows.docs.flatMap(row => {
    if (row.get("deleting")) return [];
    const parsed = DocumentSchema.safeParse({ ...row.data(), id: row.id });
    return parsed.success ? [parsed.data] : [];
  });
}

export async function readStudio(db: Firestore, uid: string): Promise<StudioGroups> {
  const groups: StudioGroups = { private: [], draft: [], scheduled: [], public: [] };
  for (const document of await listStudioDocuments(db, uid)) {
    const group = document.contentState === "draft" && document.scheduledPublishAt ? "scheduled" : document.contentState;
    groups[group].push(document);
  }
  return groups;
}

export async function readDashboard(db: Firestore, uid: string): Promise<DashboardData> {
  const documents = await listStudioDocuments(db, uid);
  const totals = documents.reduce((total, document) => {
    total.highlights += document.highlightCount ?? 0;
    total.bookmarks += document.bookmarkCount ?? 0;
    total.comments += document.commentCount ?? 0;
    return total;
  }, { highlights: 0, bookmarks: 0, comments: 0 });
  return { documents, totals };
}
