import { FieldPath, type DocumentSnapshot, type Firestore, type Query } from "firebase-admin/firestore";
import { toSearchTokens } from "../../packages/core/src/search";
import { estimateReadMinutes } from "../../packages/core/src";
import { DocumentSchema, type Document } from "../../packages/types/src/document";
import { DbError } from "../../packages/db/src/errors";

export type PublicDocument = Omit<Document, "draftToken" | "collaborators"> & { publishedAt: string };
export interface ExploreCursor { publishedAt: string; id: string }
export interface ExploreOptions {
  pageSize: number;
  cursor?: ExploreCursor | null;
  mood?: string;
  readTime?: "short" | "medium" | "long";
  ownerId?: string;
  format?: Document["format"];
  publishedAfter?: string;
}
export interface ExplorePage { items: PublicDocument[]; nextCursor: ExploreCursor | null }
export interface PublicCollection {
  slug: string;
  title: string;
  tagline?: string;
  entries: { document: PublicDocument; position: number; note?: string }[];
}

export function publicDocument(snapshot: DocumentSnapshot): PublicDocument | null {
  if (snapshot.get("contentState") !== "public" || snapshot.get("deleting")) return null;
  const record = snapshot.data();
  if (!record) return null;
  const { draftToken: _draftToken, collaborators: _collaborators, ...fields } = record;
  const parsed = DocumentSchema.safeParse({ ...fields, id: snapshot.id });
  if (!parsed.success || !parsed.data.publishedAt) return null;
  return { ...parsed.data, publishedAt: parsed.data.publishedAt };
}

export function publicDocuments(db: Firestore): Query {
  return db.collection("documents").where("contentState", "==", "public")
    .orderBy("publishedAt", "desc").orderBy(FieldPath.documentId(), "desc");
}

function matchesFilters(document: PublicDocument, options: ExploreOptions): boolean {
  if (options.ownerId && document.ownerId !== options.ownerId) return false;
  if (options.format && document.format !== options.format) return false;
  if (options.mood && document.mood !== options.mood) return false;
  if (options.publishedAfter && document.publishedAt < options.publishedAfter) return false;
  if (!options.readTime) return true;
  const minutes = document.readTimeMinutes ?? estimateReadMinutes(document.wordCount, document.typographyPreset);
  const bucket = minutes <= 5 ? "short" : minutes <= 15 ? "medium" : "long";
  return options.readTime === bucket;
}

export async function readExplorePage(base: Query, options: ExploreOptions): Promise<ExplorePage> {
  const pageSize = Number.isInteger(options.pageSize) ? Math.min(100, Math.max(1, options.pageSize)) : 24;
  const limit = Math.max(50, pageSize + 1);
  let ordered = options.cursor ? base.startAfter(options.cursor.publishedAt, options.cursor.id) : base;
  const items: PublicDocument[] = [];
  for (;;) {
    const batch = await ordered.limit(limit).get();
    for (const row of batch.docs) {
      const document = publicDocument(row);
      if (!document || !matchesFilters(document, options)) continue;
      if (items.length === pageSize) {
        const { publishedAt, id } = items[items.length - 1]!;
        return { items, nextCursor: { publishedAt, id } };
      }
      items.push(document);
    }
    if (batch.size < limit) return { items, nextCursor: null };
    ordered = base.startAfter(batch.docs[batch.docs.length - 1]);
  }
}

export function listExplore(db: Firestore, options: ExploreOptions): Promise<ExplorePage> {
  const query = publicDocuments(db);
  return readExplorePage(options.ownerId ? query.where("ownerId", "==", options.ownerId) : query, options);
}

export function searchExplore(db: Firestore, query: string, options: ExploreOptions): Promise<ExplorePage> {
  const tokens = toSearchTokens({ title: query, authorUsername: "" }).slice(0, 30);
  if (!tokens.length) return Promise.resolve({ items: [], nextCursor: null });
  return readExplorePage(publicDocuments(db).where("searchTokens", "array-contains-any", tokens), options);
}

export async function getCollection(db: Firestore, slug: string): Promise<PublicCollection> {
  if (!/^[a-z0-9-]+$/.test(slug)) throw new DbError("Collection not found.", "not-found");
  const collection = (await db.collection("collections").doc(slug).get()).data();
  if (!collection || typeof collection.title !== "string") throw new DbError("Collection not found.", "not-found");
  const entries = (Array.isArray(collection.entries) ? collection.entries : [])
    .filter((entry): entry is { documentId: string; position: number; note?: string } =>
      entry && DocumentSchema.shape.id.safeParse(entry.documentId).success && Number.isFinite(entry.position));
  const documentIds = [...new Set(entries.map(({ documentId }) => documentId))];
  const documents = documentIds.length ? await db.getAll(...documentIds.map((id) => db.collection("documents").doc(id))) : [];
  const byId = new Map(documents.map((document) => [document.id, publicDocument(document)]));
  return {
    slug,
    title: collection.title,
    ...(typeof collection.tagline === "string" && { tagline: collection.tagline }),
    entries: entries.sort((a, b) => a.position - b.position).flatMap(({ documentId, position, note }) => {
      const document = byId.get(documentId);
      return document ? [{ document, position, ...(typeof note === "string" && { note }) }] : [];
    }),
  };
}
