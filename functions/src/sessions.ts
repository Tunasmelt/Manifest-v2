import type { Firestore } from "firebase-admin/firestore";
import { DbError } from "../../packages/db/src/errors";

export interface WritingSession { date: string; wordCount: number }

export async function listWritingSessions(_db: Firestore, _uid: string): Promise<WritingSession[]> {
  throw new DbError("Writing sessions are pending.", "unknown");
}
