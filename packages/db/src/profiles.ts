import type { Firestore } from "firebase/firestore";
import type { Profile } from "@manifest/types";

export async function readProfile(_db: Firestore, _uid: string): Promise<Profile> {
  throw new Error("FEAT-004 read profile stub");
}

export async function claimUsername(_db: Firestore, _uid: string, _username: string): Promise<void> {
  throw new Error("FEAT-004 claim username stub");
}

export async function saveProfileInterests(_db: Firestore, _uid: string, _interests: string[]): Promise<void> {
  throw new Error("FEAT-004 save interests stub");
}
