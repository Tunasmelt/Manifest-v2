import "server-only";

// FEAT-017 web client of the Neon editor, authenticated by the Neon Auth session (ADR-008). Imports no Firebase module.
import { requestNeonEditor, type NeonEditorCommand } from "@manifest/db/neon-editor";
import type { ContentState } from "@manifest/types";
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

type Result<C> = C extends NeonPublicationCommand ? Publication
  : C extends NeonEditorCommand ? Awaited<ReturnType<typeof requestNeonEditor<C & NeonEditorCommand>>> : never;

export async function webNeonEditor<C extends NeonEditorCommand | NeonPublicationCommand>(command: C): Promise<Result<C>> {
  const endpoint = process.env.MANIFEST_NEON_EDITOR_URL;
  if (!endpoint) throw new Error("MANIFEST_NEON_EDITOR_URL is not set.");
  // The Neon Auth access token of the current request, read by currentAccount() through neonAuthToken().
  const token = (await currentAccount())?.token;
  if (!token) throw new DbError("Sign in to edit documents.", "forbidden");
  return requestNeonEditor(endpoint, `Bearer ${token}`, command as NeonEditorCommand) as Promise<Result<C>>;
}
