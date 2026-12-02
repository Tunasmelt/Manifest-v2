import type { Firestore } from "firebase-admin/firestore";
import type { Document } from "../../packages/types/src/document";
import { DbError } from "../../packages/db/src/errors";

export type PublicDocument = Omit<Document, "draftToken" | "collaborators"> & { publishedAt: string; mood?: string };
export interface ExploreCursor { publishedAt: string; id: string }
export interface ExploreOptions {
  pageSize: number;
  cursor?: ExploreCursor | null;
  mood?: string;
  readTime?: "short" | "medium" | "long";
  ownerId?: string;
}
export interface ExplorePage { items: PublicDocument[]; nextCursor: ExploreCursor | null }
export interface PublicCollection {
  slug: string;
  title: string;
  tagline?: string;
  entries: { document: PublicDocument; position: number; note?: string }[];
}

function unimplemented(): never {
  throw new DbError("Discovery operations are unimplemented.", "unknown");
}

export async function listExplore(_db: Firestore, _options: ExploreOptions): Promise<ExplorePage> {
  unimplemented();
}

export async function searchExplore(_db: Firestore, _query: string, _options: ExploreOptions): Promise<ExplorePage> {
  unimplemented();
}

export async function getCollection(_db: Firestore, _slug: string): Promise<PublicCollection> {
  unimplemented();
}
