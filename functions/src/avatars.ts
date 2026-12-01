import type { Firestore } from "firebase-admin/firestore";
import type { Bucket } from "./uploads";
import { DbError } from "../../packages/db/src/errors";

export async function uploadAvatar(
  _db: Firestore, _bucket: Bucket, _uid: string, _bytes: Uint8Array,
): Promise<{ url: string }> {
  throw new DbError("Avatar uploads are unimplemented.", "unknown");
}
