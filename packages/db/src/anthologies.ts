// FEAT-012 (ADR-008, Phase 8 step 13): anthologies through POST /editor/anthology. Imports no Firebase module.
import type { ContentState, Document } from "@manifest/types";
import { DbError } from "./errors";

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

export type AnthologyDocument = Pick<Document, "id" | "title" | "format" | "wordCount" | "pageCount" | "readTimeMinutes" | "contentState">;

export type VisibleAnthology = Omit<Anthology, "entries"> & {
  entries: (AnthologyEntry & { document: AnthologyDocument })[];
};

/** POST /editor/anthology commands of the Neon editor. */
export type AnthologyCommand =
  | { kind: "anthologies" }
  | { kind: "anthology"; anthologyId: string }
  | { kind: "createAnthology"; title: string; tagline?: string }
  | { kind: "updateAnthology"; anthologyId: string; title?: string; tagline?: string | null }
  | { kind: "anthologyState"; anthologyId: string; state: ContentState }
  | { kind: "deleteAnthology"; anthologyId: string }
  | { kind: "addEntry"; anthologyId: string; documentId: string; position?: number }
  | { kind: "reorderEntries"; anthologyId: string; documentIds: string[] }
  | { kind: "updateEntry"; anthologyId: string; documentId: string; chapterTitle: string | null; chapterNote: string | null }
  | { kind: "removeEntry"; anthologyId: string; documentId: string };

export type AnthologyResults = {
  anthologies: Anthology[];
  anthology: VisibleAnthology;
  createAnthology: Anthology;
  updateAnthology: null;
  anthologyState: null;
  deleteAnthology: null;
  addEntry: null;
  reorderEntries: null;
  updateEntry: null;
  removeEntry: null;
};

/** The answer of POST /editor/images?anthologyId= for its owner. */
export interface AnthologyCover { storagePath: string; coverImageUrl: string }

/** Answers a POST /editor/anthology (or anthology cover) response, or throws the DbError kind its status maps to. */
export async function anthologyAnswer<T>(response: Response): Promise<T> {
  const payload = await response.json().catch(() => null) as { data?: unknown; error?: unknown } | null;
  if (response.ok && payload && "data" in payload) return payload.data as T;
  const message = typeof payload?.error === "string" ? payload.error : "The Neon editor could not complete the request.";
  switch (response.status) {
    case 400: throw new DbError(message, "invalid");
    case 401:
    case 403: throw new DbError(message, "forbidden");
    case 404: throw new DbError(message, "not-found");
    case 409: throw new DbError(message, "conflict");
    case 429:
    case 502:
    case 503:
    case 504: throw new DbError(message, "network");
    default: throw new DbError(message, "unknown");
  }
}
