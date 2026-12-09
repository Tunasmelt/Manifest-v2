"use server";

// FEAT-008 (ADR-008): collaborators are managed through the Neon editor. Imports no Firebase module.
import { webNeonEditor, type Collaborator, type CollaboratorRole } from "@/lib/server/neon-editor";
import { DbError } from "../../../../packages/db/src/errors";

function errorMessage(error: unknown) {
  if (!(error instanceof DbError)) return "Could not update collaborators.";
  if (error.kind === "not-found") return "No writer has that username.";
  if (error.kind === "forbidden") return "Only the author can manage collaborators.";
  if (error.kind === "invalid") return "Check the username and role.";
  return error.message;
}

export async function invite(
  documentId: string, username: string, role: CollaboratorRole,
): Promise<{ collaborator: Collaborator; error?: undefined } | { collaborator?: undefined; error: string }> {
  try {
    return { collaborator: await webNeonEditor({ kind: "invite", documentId, username, role }) };
  } catch (error) {
    return { error: errorMessage(error) };
  }
}

export async function revoke(
  documentId: string, uid: string,
): Promise<{ ok: true; error?: undefined } | { ok?: undefined; error: string }> {
  try {
    await webNeonEditor({ kind: "revoke", documentId, collaboratorUid: uid });
    return { ok: true };
  } catch (error) {
    return { error: errorMessage(error) };
  }
}
