"use server";

import { currentAccount, firebaseDb } from "@/lib/server/firebase";
import type { CollaboratorRole } from "@manifest/db/collaborators";
import { inviteCollaborator, revokeCollaborator } from "../../../../functions/src/collaborators";
import { DbError } from "../../../../packages/db/src/errors";

function errorMessage(error: unknown) {
  return error instanceof DbError ? error.message : "Could not update collaborators.";
}

export async function invite(documentId: string, username: string, role: CollaboratorRole) {
  try {
    const account = await currentAccount();
    if (!account) return { error: "Sign in to manage collaborators." };
    return { collaborator: await inviteCollaborator(firebaseDb(), account.uid, documentId, username, role) };
  } catch (error) {
    return { error: errorMessage(error) };
  }
}

export async function revoke(documentId: string, uid: string) {
  try {
    const account = await currentAccount();
    if (!account) return { error: "Sign in to manage collaborators." };
    await revokeCollaborator(firebaseDb(), account.uid, documentId, uid);
    return { ok: true };
  } catch (error) {
    return { error: errorMessage(error) };
  }
}
