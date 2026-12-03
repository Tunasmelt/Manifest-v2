import type { Firestore } from "firebase-admin/firestore";
import { DbError } from "../../packages/db/src/errors";
import type { Document } from "../../packages/types/src/document";

export type StudioGroups = Record<"private" | "draft" | "scheduled" | "public", Document[]>;
export interface DashboardData {
  documents: Document[];
  totals: { highlights: number; bookmarks: number; comments: number };
}

export async function readStudio(_db: Firestore, _uid: string): Promise<StudioGroups> {
  throw new DbError("The studio is pending.", "unknown");
}

export async function readDashboard(_db: Firestore, _uid: string): Promise<DashboardData> {
  throw new DbError("The dashboard is pending.", "unknown");
}
