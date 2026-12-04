// FEAT-017 mobile client of the Neon editor, authenticated by Neon Auth (ADR-008). Imports no Firebase module.
import { DbError } from "@manifest/db";
import { requestNeonEditor, type NeonEditorCommand } from "@manifest/db/neon-editor";
import { accessToken } from "./neon-auth";

export async function mobileNeonEditor<C extends NeonEditorCommand>(command: C) {
  const endpoint = process.env.EXPO_PUBLIC_MANIFEST_NEON_EDITOR_URL;
  let token: string | null;
  try {
    token = endpoint ? await accessToken() : null;
  } catch {
    throw new DbError("Couldn't reach sign-in. Try again.", "network");
  }
  if (!endpoint || !token) throw new DbError("Sign in to edit documents.", "forbidden");
  return requestNeonEditor(endpoint, "Bearer " + token, command);
}
