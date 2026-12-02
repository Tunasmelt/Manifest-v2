import type { Firestore } from "firebase-admin/firestore";
import { publicDocuments, readExplorePage, type PublicDocument } from "./discovery";
import { DbError } from "../../packages/db/src/errors";

export async function setFollow(
  db: Firestore, actorUid: string, targetUid: string, following: boolean,
): Promise<{ following: boolean; followingCount: number; followerCount: number }> {
  if (!actorUid) throw new DbError("Sign in to follow a writer.", "forbidden");
  if (actorUid === targetUid) throw new DbError("You cannot follow yourself.", "invalid");
  if (!targetUid || targetUid.includes("/") || typeof following !== "boolean") {
    throw new DbError("Invalid follow request.", "invalid");
  }
  const actor = db.collection("users").doc(actorUid);
  const target = db.collection("users").doc(targetUid);
  const outbound = actor.collection("following").doc(targetUid);
  const inbound = target.collection("followers").doc(actorUid);
  return db.runTransaction(async (transaction) => {
    const [actorProfile, targetProfile, edge, reverse] = await transaction.getAll(actor, target, outbound, inbound);
    if (!actorProfile?.exists || !targetProfile?.exists) throw new DbError("Profile not found.", "not-found");
    const wasFollowing = Boolean(edge?.exists || reverse?.exists);
    const change = Number(following) - Number(wasFollowing);
    const followingCount = Math.max(0, (actorProfile.get("followingCount") ?? 0) + change);
    const followerCount = Math.max(0, (targetProfile.get("followerCount") ?? 0) + change);
    if (change) {
      transaction.update(actor, { followingCount });
      transaction.update(target, { followerCount });
    }
    if (following) {
      if (!edge?.exists) transaction.set(outbound, { uid: targetUid });
      if (!reverse?.exists) transaction.set(inbound, { uid: actorUid });
    } else {
      if (edge?.exists) transaction.delete(outbound);
      if (reverse?.exists) transaction.delete(inbound);
    }
    return { following, followingCount, followerCount };
  });
}

export async function listFollowingFeed(db: Firestore, uid: string, pageSize: number): Promise<PublicDocument[]> {
  const refs = await db.collection("users").doc(uid).collection("following").listDocuments();
  const base = publicDocuments(db);
  const queries = [];
  for (let start = 0; start < refs.length; start += 30) {
    const ids = refs.slice(start, start + 30).map(({ id }) => id);
    queries.push(readExplorePage(base.where("ownerId", "in", ids), { pageSize }));
  }
  const pages = await Promise.all(queries);
  return pages.flatMap(({ items }) => items)
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt) || (a.id < b.id ? 1 : -1))
    .slice(0, pageSize);
}
