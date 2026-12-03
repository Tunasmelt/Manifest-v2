import { randomUUID } from "node:crypto";
import { FieldValue, type DocumentSnapshot, type Firestore, type Transaction } from "firebase-admin/firestore";
import { canTransition } from "../../packages/core/src/content-state";
import { DbError } from "../../packages/db/src/errors";
import { ContentStateSchema, DocumentSchema, type ContentState, type Document } from "../../packages/types/src/document";

export interface AnthologyEntry {
  documentId: string;
  position: number;
  chapterTitle?: string;
  chapterNote?: string;
}

export interface Anthology {
  id: string;
  ownerId: string;
  title: string;
  tagline?: string;
  coverImageUrl?: string;
  contentState: ContentState;
  createdAt: string;
  updatedAt: string;
  entries: AnthologyEntry[];
}

export type VisibleAnthology = Omit<Anthology, "entries"> & {
  entries: (AnthologyEntry & {
    document: Pick<Document, "id" | "title" | "format" | "wordCount" | "pageCount" | "readTimeMinutes" | "contentState" | "authorSummary" | "coverImageUrl">;
  })[];
};

function anthologyId(id: string): string {
  if (!DocumentSchema.shape.id.safeParse(id).success) throw new DbError("Invalid anthology ID.", "invalid");
  return id;
}

function signedIn(uid: string) {
  if (typeof uid !== "string" || !uid.trim()) throw new DbError("Sign in to manage anthologies.", "forbidden");
}

function field(value: unknown, label: string, limit: number, required = false): string {
  if (typeof value !== "string" || (required && !value.trim()) || value.trim().length > limit) {
    throw new DbError(label + " must be " + (required ? "between 1 and " : "at most ") + limit + " characters.", "invalid");
  }
  return value.trim();
}

type StoredAnthology = Anthology & { coverStoragePath?: string };

function fromSnapshot(snapshot: DocumentSnapshot): StoredAnthology | undefined {
  if (!snapshot.exists) return undefined;
  return { ...(snapshot.data() as Omit<StoredAnthology, "id">), id: snapshot.id };
}

function ordered(entries: AnthologyEntry[]): AnthologyEntry[] {
  return entries.map((entry, position) => ({ ...entry, position }));
}

function now() {
  return new Date().toISOString();
}

async function change(
  db: Firestore, uid: string, id: string,
  mutate: (anthology: StoredAnthology, tx: Transaction) => Promise<object | null> | object | null,
): Promise<void> {
  signedIn(uid);
  const ref = db.collection("anthologies").doc(anthologyId(id));
  await db.runTransaction(async tx => {
    const anthology = fromSnapshot(await tx.get(ref));
    if (!anthology) throw new DbError("Anthology not found.", "not-found");
    if (anthology.ownerId !== uid) throw new DbError("You cannot manage this anthology.", "forbidden");
    const patch = await mutate(anthology, tx);
    if (patch === null) tx.delete(ref);
    else if (Object.keys(patch).length) tx.update(ref, { ...patch, updatedAt: now() });
  });
}

export async function createAnthology(
  db: Firestore, uid: string, input: { title: string; tagline?: string },
): Promise<Anthology> {
  signedIn(uid);
  const title = field(input.title, "Title", 120, true);
  const tagline = input.tagline === undefined ? "" : field(input.tagline, "Tagline", 300);
  const id = randomUUID();
  const createdAt = now();
  const anthology: Anthology = {
    id, ownerId: uid, title, ...(tagline && { tagline }), contentState: "private",
    createdAt, updatedAt: createdAt, entries: [],
  };
  await db.collection("anthologies").doc(id).create(anthology);
  return anthology;
}

export async function updateAnthology(
  db: Firestore, uid: string, id: string, input: { title?: string; tagline?: string | null },
): Promise<void> {
  const title = input.title === undefined ? undefined : field(input.title, "Title", 120, true);
  const tagline = input.tagline == null ? "" : field(input.tagline, "Tagline", 300);
  await change(db, uid, id, () => ({
    ...(title !== undefined && { title }),
    ...(input.tagline !== undefined && { tagline: tagline || FieldValue.delete() }),
  }));
}

export async function deleteAnthology(db: Firestore, uid: string, id: string): Promise<string | undefined> {
  let coverStoragePath: string | undefined;
  await change(db, uid, id, anthology => {
    coverStoragePath = anthology.coverStoragePath;
    return null;
  });
  return coverStoragePath;
}

export async function setAnthologyCover(
  db: Firestore, uid: string, id: string, image: { imageUrl: string; storagePath: string },
): Promise<string | undefined> {
  let previous: string | undefined;
  await change(db, uid, id, anthology => {
    previous = anthology.coverStoragePath;
    return { coverImageUrl: image.imageUrl, coverStoragePath: image.storagePath };
  });
  return previous;
}

export function anthologyCoverPrefix(uid: string, id: string): string {
  signedIn(uid);
  if (uid.includes("/")) throw new DbError("Invalid author ID.", "invalid");
  return "document-images/" + uid + "/anthologies/" + anthologyId(id) + "/";
}

export async function setAnthologyState(db: Firestore, uid: string, id: string, state: ContentState): Promise<void> {
  if (!ContentStateSchema.safeParse(state).success) throw new DbError("Invalid content state.", "invalid");
  await change(db, uid, id, anthology => {
    if (state === anthology.contentState) return {};
    const result = canTransition(anthology.contentState, state);
    if (!result.ok) throw new DbError(result.reason, "invalid");
    return { contentState: state };
  });
}

export async function addAnthologyEntry(
  db: Firestore, uid: string, id: string, documentId: string, position?: number,
): Promise<void> {
  if (!DocumentSchema.shape.id.safeParse(documentId).success ||
      (position !== undefined && (!Number.isSafeInteger(position) || position < 0))) {
    throw new DbError("Invalid anthology entry.", "invalid");
  }
  await change(db, uid, id, async (anthology, tx) => {
    const document = await tx.get(db.collection("documents").doc(documentId));
    if (!document.exists || document.get("ownerId") !== uid) {
      throw new DbError("You can only add your own documents.", "forbidden");
    }
    if (document.get("deleting")) throw new DbError("This document is being deleted.", "conflict");
    if (anthology.entries.some(entry => entry.documentId === documentId)) {
      throw new DbError("That document is already in this anthology.", "conflict");
    }
    const entries = [...anthology.entries];
    entries.splice(position ?? entries.length, 0, { documentId, position: 0 });
    return { entries: ordered(entries) };
  });
}

export async function reorderAnthologyEntries(db: Firestore, uid: string, id: string, ids: string[]): Promise<void> {
  await change(db, uid, id, anthology => {
    const byId = new Map(anthology.entries.map(entry => [entry.documentId, entry]));
    if (!Array.isArray(ids) || ids.length !== byId.size || new Set(ids).size !== byId.size ||
        ids.some(documentId => !byId.has(documentId))) {
      throw new DbError("Reorder the current chapters without adding or removing any.", "invalid");
    }
    return { entries: ordered(ids.map(documentId => byId.get(documentId)!)) };
  });
}

export async function updateAnthologyEntry(
  db: Firestore, uid: string, id: string, documentId: string,
  input: { chapterTitle: string | null; chapterNote: string | null },
): Promise<void> {
  const chapterTitle = input.chapterTitle === null ? "" : field(input.chapterTitle, "Chapter title", 120);
  const chapterNote = input.chapterNote === null ? "" : field(input.chapterNote, "Chapter note", 500);
  await change(db, uid, id, anthology => {
    if (!anthology.entries.some(entry => entry.documentId === documentId)) {
      throw new DbError("Chapter not found.", "not-found");
    }
    return {
      entries: anthology.entries.map(entry => entry.documentId === documentId
        ? { documentId, position: entry.position, ...(chapterTitle && { chapterTitle }), ...(chapterNote && { chapterNote }) }
        : entry),
    };
  });
}

function withoutEntry(anthology: Anthology, documentId: string) {
  return ordered(anthology.entries.filter(entry => entry.documentId !== documentId));
}

export async function removeAnthologyEntry(db: Firestore, uid: string, id: string, documentId: string): Promise<void> {
  await change(db, uid, id, anthology => ({ entries: withoutEntry(anthology, documentId) }));
}

export async function removeDocumentFromAnthologies(db: Firestore, uid: string, documentId: string): Promise<void> {
  const owned = await db.collection("anthologies").where("ownerId", "==", uid).get();
  for (const candidate of owned.docs) {
    if (!fromSnapshot(candidate)?.entries.some(entry => entry.documentId === documentId)) continue;
    await db.runTransaction(async tx => {
      const anthology = fromSnapshot(await tx.get(candidate.ref));
      if (!anthology || anthology.ownerId !== uid) return;
      const entries = withoutEntry(anthology, documentId);
      if (entries.length < anthology.entries.length) tx.update(candidate.ref, { entries, updatedAt: now() });
    });
  }
}

export async function listOwnedAnthologies(db: Firestore, uid: string): Promise<Anthology[]> {
  signedIn(uid);
  const stored = await db.collection("anthologies").where("ownerId", "==", uid).get();
  return stored.docs.map(snapshot => fromSnapshot(snapshot)!)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.id.localeCompare(b.id));
}

export async function readAnthology(db: Firestore, id: string, uid?: string): Promise<VisibleAnthology> {
  const ref = db.collection("anthologies").doc(anthologyId(id));
  return db.runTransaction(async tx => {
    const anthology = fromSnapshot(await tx.get(ref));
    if (!anthology || (anthology.contentState !== "public" && anthology.ownerId !== uid)) {
      throw new DbError("Anthology not found.", "not-found");
    }
    const documents = new Map(anthology.entries.length
      ? (await tx.getAll(...anthology.entries.map(entry => db.collection("documents").doc(entry.documentId))))
          .map(document => [document.id, document] as const)
      : []);
    const entries = anthology.entries.flatMap(entry => {
      const snapshot = documents.get(entry.documentId);
      if (!snapshot?.exists || snapshot.get("deleting") || snapshot.get("ownerId") !== anthology.ownerId ||
          (anthology.contentState === "public" && snapshot.get("contentState") !== "public")) return [];
      const parsed = DocumentSchema.safeParse(snapshot.data());
      if (!parsed.success) return [];
      const { id, title, format, wordCount, pageCount, readTimeMinutes, contentState, authorSummary, coverImageUrl } = parsed.data;
      return [{ ...entry, document: { id, title, format, wordCount, pageCount, contentState,
        ...(readTimeMinutes !== undefined && { readTimeMinutes }),
        ...(authorSummary && { authorSummary }), ...(coverImageUrl && { coverImageUrl }),
      } }];
    });
    const { id: anthologyId, ownerId, title, tagline, coverImageUrl, contentState, createdAt, updatedAt } = anthology;
    return { id: anthologyId, ownerId, title, contentState, createdAt, updatedAt, entries,
      ...(tagline && { tagline }), ...(coverImageUrl && { coverImageUrl }),
    };
  }, { readOnly: true });
}
