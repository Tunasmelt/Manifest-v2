import { FieldValue, type Firestore, type Transaction } from "firebase-admin/firestore";
import { localDateKey } from "../../packages/core/src/streaks";
import { DbError } from "../../packages/db/src/errors";

export interface WritingSession { date: string; wordCount: number }

export function writingDate(now: Date, timeZone: string): string {
  if (typeof timeZone !== "string" || !timeZone || timeZone.length > 100) {
    throw new DbError("Invalid writing time zone.", "invalid");
  }
  try {
    return localDateKey(now, timeZone);
  } catch (error) {
    if (error instanceof RangeError) throw new DbError("Invalid writing date or time zone.", "invalid");
    throw error;
  }
}

function sessions(db: Firestore, uid: string) {
  if (!uid || uid.includes("/")) throw new DbError("Sign in to view writing activity.", "forbidden");
  return db.collection("users").doc(uid).collection("sessions");
}

export function recordWritingWords(tx: Transaction, db: Firestore, uid: string, date: string, wordsAdded: number): void {
  if (wordsAdded > 0) {
    tx.set(sessions(db, uid).doc(date), { wordCount: FieldValue.increment(wordsAdded) }, { merge: true });
  }
}

export async function listWritingSessions(db: Firestore, uid: string): Promise<WritingSession[]> {
  const records = await sessions(db, uid).get();
  return records.docs.flatMap(record => {
    const wordCount: unknown = record.get("wordCount");
    return /^\d{4}-\d{2}-\d{2}$/.test(record.id) && typeof wordCount === "number" && Number.isSafeInteger(wordCount) && wordCount >= 0
      ? [{ date: record.id, wordCount }] : [];
  }).sort((left, right) => left.date.localeCompare(right.date));
}
