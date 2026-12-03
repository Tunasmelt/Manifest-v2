import { timingSafeEqual } from "node:crypto";
import { FieldValue, type DocumentReference, type DocumentSnapshot, type Firestore, type Transaction } from "firebase-admin/firestore";
import { DbError } from "../../packages/db/src/errors";
import { DocumentSchema, PageSchema, type Document, type Page } from "../../packages/types/src/document";

interface ReaderDocument {
  document: Omit<Document, "draftToken">;
  pages: Page[];
}

export function draftAccessRef(document: DocumentReference) {
  return document.collection("private").doc("sharing");
}

export function storedDraftToken(access: DocumentSnapshot, document: DocumentSnapshot): string | null {
  const value = access.get("draftToken") ?? document.get("draftToken");
  return typeof value === "string" && value.length > 0 ? value : null;
}

export function migrateInlineDraftToken(transaction: Transaction, document: DocumentSnapshot, access: DocumentSnapshot): string | null {
  const token = storedDraftToken(access, document);
  if (document.get("draftToken") !== undefined) {
    if (token) transaction.set(access.ref, { draftToken: token });
    transaction.update(document.ref, { draftToken: FieldValue.delete() });
  }
  return token;
}

export function withoutDraftToken(value: Document): Omit<Document, "draftToken"> {
  const { draftToken: _draftToken, ...document } = value;
  return document;
}

export async function readDraftToken(db: Firestore, authorUid: string, documentId: string): Promise<string | null> {
  if (!authorUid) throw new DbError("Draft link unavailable.", "forbidden");
  if (!DocumentSchema.shape.id.safeParse(documentId).success) throw new DbError("Document not found.", "not-found");
  const ref = db.collection("documents").doc(documentId);
  return db.runTransaction(async (transaction) => {
    const document = await transaction.get(ref);
    if (!document.exists || document.get("deleting")) throw new DbError("Document not found.", "not-found");
    if (document.get("ownerId") !== authorUid) throw new DbError("Draft link unavailable.", "forbidden");
    const access = await transaction.get(draftAccessRef(ref));
    return migrateInlineDraftToken(transaction, document, access);
  });
}

export async function readDraftByToken(db: Firestore, documentId: string, token: string): Promise<ReaderDocument> {
  const denied = () => new DbError("Draft link unavailable.", "forbidden");
  if (!DocumentSchema.shape.id.safeParse(documentId).success || typeof token !== "string" || !token || token.length > 128) throw denied();
  const ref = db.collection("documents").doc(documentId);
  return db.runTransaction(async (transaction) => {
    const document = await transaction.get(ref);
    if (!document.exists || document.get("deleting") || document.get("contentState") !== "draft") throw denied();
    const expected = storedDraftToken(await transaction.get(draftAccessRef(ref)), document);
    if (!expected) throw denied();
    const left = Buffer.from(token);
    const right = Buffer.from(expected);
    if (left.length !== right.length || !timingSafeEqual(left, right)) throw denied();
    return readPages(transaction, document);
  }, { readOnly: true });
}

export async function readDocumentForReader(db: Firestore, documentId: string, uid?: string): Promise<ReaderDocument> {
  if (!DocumentSchema.shape.id.safeParse(documentId).success) throw new DbError("Document not found.", "not-found");
  const ref = db.collection("documents").doc(documentId);
  return db.runTransaction(async (transaction) => {
    const document = await transaction.get(ref);
    if (!document.exists) throw new DbError("Document not found.", "not-found");
    const role = uid ? document.get("collaborators")?.[uid] : undefined;
    const allowed = document.get("contentState") === "public" || (uid && document.get("ownerId") === uid)
      || role === "viewer" || role === "commenter" || role === "editor";
    if (document.get("deleting") || !allowed) throw new DbError("Document unavailable.", "forbidden");
    return readPages(transaction, document);
  }, { readOnly: true });
}

async function readPages(transaction: Transaction, snapshot: DocumentSnapshot): Promise<ReaderDocument> {
  const document = DocumentSchema.safeParse(snapshot.data());
  if (!document.success || document.data.id !== snapshot.id) throw new DbError("Invalid stored document.", "invalid");
  const pages = await transaction.get(snapshot.ref.collection("pages").orderBy("position"));
  return {
    document: withoutDraftToken(document.data),
    pages: pages.docs.map((snapshot) => {
      const page = PageSchema.safeParse(snapshot.data());
      if (!page.success || page.data.id !== snapshot.id || page.data.documentId !== document.data.id) {
        throw new DbError("Invalid stored page.", "invalid");
      }
      return page.data;
    }),
  };
}
