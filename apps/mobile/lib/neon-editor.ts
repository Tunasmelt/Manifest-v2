import { DbError } from "@manifest/db";
import { requestNeonEditor, type NeonEditorCommand } from "@manifest/db/neon-editor";
import { mobileFirebase } from "./firebase";

const endpoint = process.env.EXPO_PUBLIC_MANIFEST_NEON_EDITOR_URL;
export const neonEditorPreview = Boolean(endpoint);

export async function mobileNeonEditor<C extends NeonEditorCommand>(command: C) {
  const account = mobileFirebase().auth.currentUser;
  if (!account || !endpoint) throw new DbError("Sign in to open the Neon editor preview.", "forbidden");
  return requestNeonEditor(endpoint, "Bearer " + await account.getIdToken(), command);
}
