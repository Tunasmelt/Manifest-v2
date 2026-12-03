import { doc, runTransaction, updateDoc, type Firestore } from "firebase/firestore";
import { ProfileSchema, type Profile } from "@manifest/types";
import { readRecord } from "./client";
import { DbError } from "./errors";

const reserved = new Set([
  "admin", "manifest", "support", "help", "api", "www", "static", "explore", "create", "read", "editor",
]);

export function isClaimableUsername(username: string): boolean {
  return /^[a-z0-9_]{3,30}$/.test(username) && !username.startsWith("user_") && !reserved.has(username);
}

export function readProfile(db: Firestore, uid: string): Promise<Profile> {
  return readRecord(doc(db, "users", uid), ProfileSchema);
}

export async function claimUsername(db: Firestore, uid: string, username: string): Promise<void> {
  if (!isClaimableUsername(username)) throw new DbError("Choose a valid username.", "invalid");
  const profile = doc(db, "users", uid);
  const target = doc(db, "usernames", username);

  try {
    await runTransaction(db, async (transaction) => {
      const current = await transaction.get(profile);
      if (!current.exists()) throw new DbError("Profile is still being created.", "not-found");
      const previous = current.get("username");
      if (previous === username) return;
      if (typeof previous !== "string" || !previous.startsWith("user_")) {
        throw new DbError("This profile already has a username.", "conflict");
      }

      const reservation = await transaction.get(target);
      if (reservation.exists()) throw new DbError("That username is already taken.", "conflict");

      const temporary = doc(db, "usernames", previous);
      const oldReservation = await transaction.get(temporary);
      transaction.set(target, { uid });
      transaction.update(profile, { username });
      if (oldReservation.exists() && oldReservation.get("uid") === uid) transaction.delete(temporary);
    });
  } catch (error) {
    throw DbError.from(error);
  }
}

export async function saveProfileInterests(db: Firestore, uid: string, interests: string[]): Promise<void> {
  try {
    await updateDoc(doc(db, "users", uid), { interests: [...new Set(interests)] });
  } catch (error) {
    throw DbError.from(error);
  }
}
