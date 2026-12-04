import type { Document, Page, Profile, TypographyPreset } from "@manifest/types";
import type { DocumentCommand } from "./documents";
import { DbError } from "./errors";

export type NeonDocumentCursor = Pick<Document, "updatedAt" | "id">;
export type NeonDocumentList = { items: Document[]; nextCursor: NeonDocumentCursor | null };

export type NeonEditorCommand =
  | { kind: "profile" }
  | { kind: "list"; cursor?: NeonDocumentCursor }
  | Extract<DocumentCommand, { kind: "create" }>
  | Extract<DocumentCommand, { kind: "append" }>
  | Extract<DocumentCommand, { kind: "reorder" }>
  | (Extract<DocumentCommand, { kind: "deletePage" }> & { expectedUpdatedAt: string })
  | (Extract<DocumentCommand, { kind: "deleteDocument" }> & { expectedUpdatedAt: string })
  | { kind: "open"; documentId: string }
  | { kind: "rename"; documentId: string; title: string }
  | { kind: "typography"; documentId: string; typographyPreset: TypographyPreset }
  | (Extract<DocumentCommand, { kind: "save" }> & { expectedUpdatedAt: string });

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
      case 404: throw new DbError("Document or page not found.", "not-found");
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
