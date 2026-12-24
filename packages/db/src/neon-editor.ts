import type { CanvasFormat, ContentState, Document, Page, Profile, TypographyPreset } from "@manifest/types";
import { DbError } from "./errors";

export type NeonDocumentCursor = Pick<Document, "updatedAt" | "id">;
export type NeonDocumentList = { items: Document[]; nextCursor: NeonDocumentCursor | null };

export type CollaboratorRole = "viewer" | "commenter" | "editor";
export interface Collaborator { uid: string; username: string; role: CollaboratorRole }
export interface SharedDocument { document: Document; role: CollaboratorRole }
export type NeonSharingCommand =
  | { kind: "invite"; documentId: string; username: string; role: CollaboratorRole }
  | { kind: "revoke"; documentId: string; collaboratorUid: string }
  | { kind: "collaborators"; documentId: string }
  | { kind: "shared" };

export interface NeonPublication {
  contentState: ContentState;
  draftToken: string | null;
  scheduledPublishAt: string | null;
  publishedAt: string | null;
}

export type NeonEditorCommand = NeonSharingCommand
  | { kind: "profile" }
  | { kind: "list"; cursor?: NeonDocumentCursor }
  | { kind: "create"; format: CanvasFormat; typographyPreset: TypographyPreset; title?: string }
  | { kind: "append"; documentId: string }
  | { kind: "reorder"; documentId: string; pageIds: string[] }
  | { kind: "deletePage"; documentId: string; pageId: string; expectedUpdatedAt: string }
  | { kind: "deleteDocument"; documentId: string; expectedUpdatedAt: string }
  | { kind: "open"; documentId: string }
  | { kind: "rename"; documentId: string; title: string }
  | { kind: "typography"; documentId: string; typographyPreset: TypographyPreset }
  | { kind: "publication"; documentId: string; nextState: ContentState }
  | { kind: "schedulePublish"; documentId: string; publishAt: string }
  | { kind: "cancelSchedule"; documentId: string }
  | { kind: "save"; documentId: string; pageId: string; blocks: unknown; expectedUpdatedAt: string; timeZone?: string; replaceFlow?: true };

type Results = {
  profile: Profile;
  list: NeonDocumentList;
  create: { document: Document; page: Page };
  open: { document: Document; pages: Page[] };
  rename: Document;
  typography: Document;
  append: Page;
  reorder: { pages: Page[] };
  deletePage: { pages: Page[] };
  deleteDocument: { id: string };
  save: Page;
  publication: NeonPublication;
  schedulePublish: NeonPublication;
  cancelSchedule: NeonPublication;
  invite: Collaborator;
  revoke: { uid: string };
  collaborators: Collaborator[];
  shared: SharedDocument[];
};

export async function requestNeonEditor<C extends NeonEditorCommand>(
  endpoint: string, authorization: string, command: C,
): Promise<Results[C["kind"]]> {
  let response: Response;
  try {
    response = await fetch(new URL("/editor", endpoint).toString(), {
      method: "POST",
      headers: { authorization, "content-type": "application/json" },
      body: JSON.stringify(command),
    });
  } catch {
    throw new DbError("Couldn't reach the Neon editor.", "network");
  }

  if (!response.ok) {
    const message = "The Neon editor could not complete the request.";
    switch (response.status) {
      case 400: throw new DbError("Invalid editor request.", "invalid");
      case 401:
      case 403: throw new DbError("You cannot edit this document.", "forbidden");
      case 404: throw new DbError(command.kind === "invite" ? "Document or username not found. Check the username and retry." : "Document or page not found.", "not-found");
      case 409: {
        if (command.kind === "deletePage" || command.kind === "deleteDocument") {
          const body = await response.json().catch(() => null) as { error?: unknown } | null;
          throw new DbError(typeof body?.error === "string" ? body.error : message, "conflict");
        }
        throw new DbError(command.kind === "reorder"
          ? "The document's pages changed. Reopen it before reordering."
          : "This page changed since it was loaded.", "conflict");
      }
      case 429:
      case 502:
      case 503:
      case 504: throw new DbError(message, "network");
      default: throw new DbError(message, "unknown");
    }
  }
  const result = await response.json() as { data?: Results[C["kind"]] };
  if (!result.data) throw new DbError("Invalid Neon editor response.", "unknown");
  return result.data;
}
