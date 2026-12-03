import { createHash } from "node:crypto";
import { getApps, initializeApp } from "firebase-admin/app";
import type { UserRecord } from "firebase-admin/auth";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { auth } from "firebase-functions/v1";

type NewUser = Pick<UserRecord, "uid" | "displayName">;

export async function provisionProfile(
  user: NewUser,
  db = getFirestore(getApps().find(({ name }) => name === "[DEFAULT]") ?? initializeApp()),
): Promise<void> {
  const profile = db.collection("users").doc(user.uid);

  await db.runTransaction(async (transaction) => {
    if ((await transaction.get(profile)).exists) return;

    for (let attempt = 0; attempt < 5; attempt++) {
      const suffix = createHash("sha256").update(user.uid + ":" + attempt).digest("hex").slice(0, 24);
      const username = "user_" + suffix;
      const reservation = db.collection("usernames").doc(username);
      const existing = await transaction.get(reservation);
      if (existing.exists && existing.get("uid") !== user.uid) continue;

      if (!existing.exists) transaction.create(reservation, { uid: user.uid });
      transaction.create(profile, {
        id: user.uid,
        username,
        displayName: user.displayName?.trim().slice(0, 60) || "New writer",
        interests: null,
        createdAt: new Date().toISOString(),
      });
      return;
    }
    throw new Error("Unable to reserve a temporary username.");
  });
}

export const onAuthUserCreated = auth.user().onCreate((user) => provisionProfile(user));
