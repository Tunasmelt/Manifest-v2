// FEAT-017 mobile client of the Neon editor, authenticated by Neon Auth (ADR-008). Imports no Firebase module.
import { DbError } from "@manifest/db";
import { discoveryAnswer, type DiscoveryCommand, type DiscoveryResults } from "@manifest/db/explore";
import type { NeonReaderCommand, NeonReaderResults } from "@manifest/db/highlights";
import { interactionAnswer, type InteractionCommand, type InteractionResults } from "@manifest/db/interactions";
import { requestNeonEditor, type NeonEditorCommand } from "@manifest/db/neon-editor";
import type { ContentState, Document, Page } from "@manifest/types";
import { accessToken } from "./neon-auth";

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

// FEAT-013: the signed-in author's studio, writing sessions and home on the Neon editor.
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
export interface AuthorHome {
  sessions: WritingSession[];
  counts: { total: number; public: number };
  archive: { id: string; title: string; format: Document["format"]; content_state: ContentState; word_count: number; created_at: string }[];
}

export type NeonStudioCommand = { kind: "studio" } | { kind: "dashboard" } | { kind: "sessions" } | { kind: "home" };

type StudioResults = {
  studio: StudioGroups;
  dashboard: { documents: StudioDocument[]; totals: { highlights: number; bookmarks: number; comments: number } };
  sessions: WritingSession[];
  home: AuthorHome;
};

type Command = NeonEditorCommand | NeonSharingCommand | NeonReaderCommand | NeonStudioCommand;
type Result<C> = C extends NeonStudioCommand ? StudioResults[C["kind"]]
  : C extends NeonSharingCommand ? SharingResults[C["kind"]]
  : C extends NeonReaderCommand ? NeonReaderResults[C["kind"]]
  : C extends NeonEditorCommand ? Awaited<ReturnType<typeof requestNeonEditor<C & NeonEditorCommand>>> : never;

async function signedInToken(): Promise<string | null> {
  try {
    return await accessToken();
  } catch {
    throw new DbError("Couldn't reach sign-in. Try again.", "network");
  }
}

export async function mobileNeonEditor<C extends Command>(command: C): Promise<Result<C>> {
  const endpoint = process.env.EXPO_PUBLIC_MANIFEST_NEON_EDITOR_URL;
  const token = endpoint ? await signedInToken() : null;
  if (!endpoint || !token) throw new DbError("Sign in to edit documents.", "forbidden");
  return requestNeonEditor(endpoint, "Bearer " + token, command as NeonEditorCommand) as Promise<Result<C>>;
}

/**
 * FEAT-010: explore, search, collections, profiles, follows and the following list through POST /editor/discover.
 * The session is sent when there is one; follow and followingFeed need it.
 */
export async function mobileNeonDiscover<C extends DiscoveryCommand>(command: C): Promise<DiscoveryResults[C["kind"]]> {
  const endpoint = process.env.EXPO_PUBLIC_MANIFEST_NEON_EDITOR_URL;
  if (!endpoint) throw new DbError("Explore is unavailable.", "network");
  const token = await signedInToken().catch(() => null);
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (token) headers.authorization = "Bearer " + token;
  let response: Response;
  try {
    response = await fetch(new URL("/editor/discover", endpoint).toString(), {
      method: "POST", headers, body: JSON.stringify(command),
    });
  } catch {
    throw new DbError("Couldn't reach the Neon editor.", "network");
  }
  return discoveryAnswer<C>(response);
}

/**
 * FEAT-011: comments, polls, votes and counts through POST /editor/interact.
 * The session is sent when there is one; commenting, deleting and voting need it.
 */
export async function mobileNeonInteract<C extends InteractionCommand>(command: C): Promise<InteractionResults[C["kind"]]> {
  const endpoint = process.env.EXPO_PUBLIC_MANIFEST_NEON_EDITOR_URL;
  if (!endpoint) throw new DbError("Comments and polls are unavailable.", "network");
  const token = await signedInToken().catch(() => null);
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (token) headers.authorization = "Bearer " + token;
  let response: Response;
  try {
    response = await fetch(new URL("/editor/interact", endpoint).toString(), {
      method: "POST", headers, body: JSON.stringify(command),
    });
  } catch {
    throw new DbError("Couldn't reach the Neon editor.", "network");
  }
  return interactionAnswer<C>(response);
}

/**
 * FEAT-008: a document and its pages for the reader through POST /editor/read. Signed out is allowed:
 * the owner, a collaborator, anyone while public, or anyone with the draft token while it is a draft.
 */
export async function mobileNeonRead(documentId: string, draftToken?: string): Promise<{ document: Document; pages: Page[] }> {
  const endpoint = process.env.EXPO_PUBLIC_MANIFEST_NEON_EDITOR_URL;
  if (!endpoint) throw new DbError("The reader is unavailable.", "network");
  // A draft link is read by its token alone; otherwise a signed-in reader sends their session.
  const token = draftToken === undefined ? await signedInToken().catch(() => null) : null;
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (token) headers.authorization = "Bearer " + token;
  let response: Response;
  try {
    response = await fetch(new URL("/editor/read", endpoint).toString(), {
      method: "POST", headers,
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
