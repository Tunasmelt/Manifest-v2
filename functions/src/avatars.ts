import type { Firestore } from "firebase-admin/firestore";
import { DbError } from "../../packages/db/src/errors";
import { ProfileSchema } from "../../packages/types/src/profile";
import { MAX_AVATAR_BYTES, storeImage, type Bucket } from "./uploads";

export async function uploadAvatar(
  db: Firestore, bucket: Bucket, uid: string, bytes: Uint8Array,
): Promise<{ url: string }> {
  if (typeof uid !== "string" || !uid.trim() || uid.includes("/")) throw new DbError("Sign in to upload an avatar.", "forbidden");
  const profileRef = db.collection("users").doc(uid);
  if (!(await profileRef.get()).exists) throw new DbError("Your profile is still being prepared.", "not-found");

  const { imageUrl: url } = await storeImage(bucket, "avatars/" + uid + "/managed/", bytes, MAX_AVATAR_BYTES);
  await db.runTransaction(async (transaction) => {
    const [profileSnapshot, documents] = await Promise.all([
      transaction.get(profileRef), transaction.get(db.collection("documents").where("ownerId", "==", uid)),
    ]);
    const profile = ProfileSchema.safeParse(profileSnapshot.data());
    if (!profile.success) throw new DbError("Your profile is not available.", "not-found");
    const { username, displayName } = profile.data;
    transaction.update(profileRef, { avatarUrl: url });
    for (const document of documents.docs) {
      transaction.update(document.ref, { authorSummary: { username, displayName, avatarUrl: url } });
    }
  });
  return { url };
}
