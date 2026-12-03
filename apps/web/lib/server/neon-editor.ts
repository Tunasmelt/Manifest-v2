import "server-only";

import { createHmac } from "node:crypto";
import { requestNeonEditor, type NeonEditorCommand } from "@manifest/db/neon-editor";
import type { DecodedIdToken } from "firebase-admin/auth";

export function isNeonEditorPreview() {
  return Boolean(process.env.MANIFEST_NEON_EDITOR_URL);
}

export async function webNeonEditor<C extends NeonEditorCommand>(account: DecodedIdToken, command: C) {
  const endpoint = process.env.MANIFEST_NEON_EDITOR_URL;
  const secret = process.env.MANIFEST_NEON_WEB_SECRET;
  if (!endpoint || !secret || Buffer.byteLength(secret) < 32) {
    throw new Error("The web Neon editor preview requires an endpoint and signing secret.");
  }
  const claims = Buffer.from(JSON.stringify({
    uid: account.uid,
    ...(typeof account.name === "string" && { name: account.name }),
    exp: Math.floor(Date.now() / 1000) + 30,
  })).toString("base64url");
  const signature = createHmac("sha256", secret).update(claims).digest("base64url");
  return requestNeonEditor(endpoint, `Manifest-Web ${claims}.${signature}`, command);
}
