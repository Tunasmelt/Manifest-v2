import type { Firestore } from "firebase-admin/firestore";
import type { PublicDocument } from "./discovery";
import { DbError } from "../../packages/db/src/errors";

export async function setFollow(
  _db: Firestore, _actorUid: string, _targetUid: string, _following: boolean,
): Promise<{ following: boolean; followingCount: number; followerCount: number }> {
  throw new DbError("Following is unimplemented.", "unknown");
}

export async function listFollowingFeed(_db: Firestore, _uid: string, _pageSize: number): Promise<PublicDocument[]> {
  throw new DbError("The following feed is unimplemented.", "unknown");
}
