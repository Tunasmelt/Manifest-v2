import "server-only";

// FEAT-017 web client of the Neon editor, authenticated by the Neon Auth session (ADR-008). Imports no Firebase module.
import { discoveryAnswer, type DiscoveryCommand, type DiscoveryResults } from "@manifest/db/explore";
import type { NeonReaderCommand, NeonReaderResults } from "@manifest/db/highlights";
import { interactionAnswer, type InteractionCommand, type InteractionResults } from "@manifest/db/interactions";
import { requestNeonEditor, type NeonEditorCommand } from "@manifest/db/neon-editor";
import type { ContentState, Document, Page } from "@manifest/types";
import {
  anthologyAnswer, type AnthologyCommand, type AnthologyCover, type AnthologyResults,
} from "../../../../packages/db/src/anthologies";
import { DbError } from "../../../../packages/db/src/errors";
import { currentAccount } from "./auth";

// FEAT-007: publication commands of the Neon editor, each answering a Publication.
export interface Publication {
  contentState: ContentState;
  draftToken: string | null;
  scheduledPublishAt: string | null;
  publishedAt: string | null;
}

export type NeonPublicationCommand =
  | { kind: "publication"; documentId: string; nextState: ContentState; mood?: string | null }
  | { kind: "schedulePublish"; documentId: string; publishAt: string }
  | { kind: "cancelSchedule"; documentId: string };

// FEAT-008: collaborators and the shared list on the Neon editor.
export type CollaboratorRole = "viewer" | "commenter" | "editor";
export interface Collaborator {
  uid: string;
  username: string;
  role: CollaboratorRole;
}
export interface SharedDocument {
  document: Document;
  role: CollaboratorRole;
}

export type NeonSharingCommand =
  | { kind: "invite"; documentId: string; username: string; role: CollaboratorRole }
  | { kind: "revoke"; documentId: string; collaboratorUid: string }
  | { kind: "collaborators"; documentId: string }
  | { kind: "shared" };

type SharingResults = {
  invite: Collaborator;
  revoke: { uid: string };
  collaborators: Collaborator[];
  shared: SharedDocument[];
};

// FEAT-013: the signed-in author's studio, dashboard, writing sessions and home on the Neon editor.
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
export interface AuthorHome {
  sessions: WritingSession[];
  counts: { total: number; public: number };
  archive: { id: string; title: string; format: Document["format"]; content_state: ContentState; word_count: number; created_at: string }[];
}

export type NeonStudioCommand = { kind: "studio" } | { kind: "dashboard" } | { kind: "sessions" } | { kind: "home" };

type StudioResults = {
  studio: StudioGroups;
  dashboard: DashboardData;
  sessions: WritingSession[];
  home: AuthorHome;
};

type Command = NeonEditorCommand | NeonPublicationCommand | NeonSharingCommand | NeonReaderCommand | NeonStudioCommand;
type Result<C> = C extends NeonPublicationCommand ? Publication
  : C extends NeonStudioCommand ? StudioResults[C["kind"]]
  : C extends NeonSharingCommand ? SharingResults[C["kind"]]
  : C extends NeonReaderCommand ? NeonReaderResults[C["kind"]]
  : C extends NeonEditorCommand ? Awaited<ReturnType<typeof requestNeonEditor<C & NeonEditorCommand>>> : never;

function editorEndpoint(): string {
  const endpoint = process.env.MANIFEST_NEON_EDITOR_URL;
  if (!endpoint) throw new Error("MANIFEST_NEON_EDITOR_URL is not set.");
  return endpoint;
}

export async function webNeonEditor<C extends Command>(command: C): Promise<Result<C>> {
  const endpoint = editorEndpoint();
  // The Neon Auth access token of the current request, read by currentAccount() through neonAuthToken().
  const token = (await currentAccount())?.token;
  if (!token) throw new DbError("Sign in to edit documents.", "forbidden");
  return requestNeonEditor(endpoint, `Bearer ${token}`, command as NeonEditorCommand) as Promise<Result<C>>;
}

/**
 * FEAT-010: explore, search, collections, profiles, follows and the following list through POST /editor/discover.
 * The session is sent when there is one; follow and followingFeed need it.
 */
export async function webNeonDiscover<C extends DiscoveryCommand>(command: C): Promise<DiscoveryResults[C["kind"]]> {
  const endpoint = editorEndpoint();
  const token = (await currentAccount().catch(() => null))?.token;
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (token) headers.authorization = `Bearer ${token}`;
  let response: Response;
  try {
    response = await fetch(new URL("/editor/discover", endpoint).toString(), {
      method: "POST", headers, cache: "no-store", body: JSON.stringify(command),
    });
  } catch {
    throw new DbError("Couldn't reach the Neon editor.", "network");
  }
  return discoveryAnswer<C>(response);
}

/**
 * FEAT-011: comments, polls, votes and counts through POST /editor/interact.
 * The session is sent when there is one; commenting, deleting, adding a poll and voting need it.
 */
export async function webNeonInteract<C extends InteractionCommand>(command: C): Promise<InteractionResults[C["kind"]]> {
  const endpoint = editorEndpoint();
  const token = (await currentAccount().catch(() => null))?.token;
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (token) headers.authorization = `Bearer ${token}`;
  let response: Response;
  try {
    response = await fetch(new URL("/editor/interact", endpoint).toString(), {
      method: "POST", headers, cache: "no-store", body: JSON.stringify(command),
    });
  } catch {
    throw new DbError("Couldn't reach the Neon editor.", "network");
  }
  return interactionAnswer<C>(response);
}

/**
 * FEAT-012: anthologies and their entries through POST /editor/anthology.
 * The session is sent when there is one; every command except reading one anthology needs it.
 */
export async function webNeonAnthology<C extends AnthologyCommand>(command: C): Promise<AnthologyResults[C["kind"]]> {
  const endpoint = editorEndpoint();
  const token = (await currentAccount().catch(() => null))?.token;
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (token) headers.authorization = `Bearer ${token}`;
  let response: Response;
  try {
    response = await fetch(new URL("/editor/anthology", endpoint).toString(), {
      method: "POST", headers, cache: "no-store", body: JSON.stringify(command),
    });
  } catch {
    throw new DbError("Couldn't reach the Neon editor.", "network");
  }
  return anthologyAnswer<AnthologyResults[C["kind"]]>(response);
}

/** FEAT-012: uploads an anthology cover for its owner through POST /editor/images?anthologyId=. */
export async function webNeonAnthologyCover(anthologyId: string, bytes: ArrayBuffer): Promise<AnthologyCover> {
  const endpoint = editorEndpoint();
  const token = (await currentAccount())?.token;
  if (!token) throw new DbError("Sign in to manage anthologies.", "forbidden");
  const url = new URL("/editor/images", endpoint);
  url.search = new URLSearchParams({ anthologyId }).toString();
  let response: Response;
  try {
    response = await fetch(url.toString(), {
      method: "POST", cache: "no-store", body: bytes,
      headers: { authorization: `Bearer ${token}`, "content-type": "application/octet-stream" },
    });
  } catch {
    throw new DbError("Couldn't reach the Neon editor.", "network");
  }
  return anthologyAnswer<AnthologyCover>(response);
}

/**
 * FEAT-008: a document and its pages for the reader through POST /editor/read. Signed out is allowed:
 * the owner, a collaborator, anyone while public, or anyone with the draft token while it is a draft.
 */
export async function webNeonRead(documentId: string, draftToken?: string): Promise<{ document: Document; pages: Page[] }> {
  const endpoint = editorEndpoint();
  const token = (await currentAccount().catch(() => null))?.token;
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (token) headers.authorization = `Bearer ${token}`;
  let response: Response;
  try {
    response = await fetch(new URL("/editor/read", endpoint).toString(), {
      method: "POST", headers, cache: "no-store",
      body: JSON.stringify({ documentId, ...(draftToken !== undefined && { draftToken }) }),
    });
  } catch {
    throw new DbError("Couldn't reach the Neon editor.", "network");
  }
  if (!response.ok) {
    switch (response.status) {
      case 400: throw new DbError("Invalid reader request.", "invalid");
      case 401:
      case 403: throw new DbError("You cannot read this document.", "forbidden");
      case 404: throw new DbError("Document not found.", "not-found");
      case 429:
      case 502:
      case 503:
      case 504: throw new DbError("The Neon editor could not complete the request.", "network");
      default: throw new DbError("The Neon editor could not complete the request.", "unknown");
    }
  }
  const result = await response.json() as { data?: { document: Document; pages: Page[] } };
  if (!result.data) throw new DbError("Invalid Neon editor response.", "unknown");
  return result.data;
}
