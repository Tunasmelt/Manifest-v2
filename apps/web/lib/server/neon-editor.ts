import "server-only";

// FEAT-017 web client of the Neon editor, authenticated by the Neon Auth session (ADR-008). Imports no Firebase module.
import { requestNeonEditor, type NeonEditorCommand } from "@manifest/db/neon-editor";
import { DbError } from "../../../../packages/db/src/errors";
import { currentAccount } from "./auth";

export async function webNeonEditor<C extends NeonEditorCommand>(command: C) {
  const endpoint = process.env.MANIFEST_NEON_EDITOR_URL;
  if (!endpoint) throw new Error("MANIFEST_NEON_EDITOR_URL is not set.");
  // The Neon Auth access token of the current request, read by currentAccount() through neonAuthToken().
  const token = (await currentAccount())?.token;
  if (!token) throw new DbError("Sign in to edit documents.", "forbidden");
  return requestNeonEditor(endpoint, `Bearer ${token}`, command);
}
