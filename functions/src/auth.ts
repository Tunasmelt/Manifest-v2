import type { UserRecord } from "firebase-admin/auth";
import type { Firestore } from "firebase-admin/firestore";

export async function provisionProfile(
  _user: Pick<UserRecord, "uid" | "email" | "displayName" | "photoURL">,
  _db?: Firestore,
): Promise<void> {
  throw new Error("FEAT-004 profile provisioning stub");
}

export const onAuthUserCreated = provisionProfile;
