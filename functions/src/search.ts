import type { DocumentSnapshot, Firestore, Transaction } from "firebase-admin/firestore";
import { toSearchTokens } from "../../packages/core/src";
import type { Document } from "../../packages/types/src/document";

type Indexable = Pick<Document, "title" | "excerpt" | "authorSummary">;

export function searchTokens(document: Indexable): string[] {
  return toSearchTokens({ title: document.title, ...(document.excerpt !== undefined && { excerpt: document.excerpt }),
    authorUsername: document.authorSummary?.username ?? "" });
}

export function authorSummary(profile: DocumentSnapshot): Document["authorSummary"] {
  const { username, displayName, avatarUrl } = profile.data() ?? {};
  if (typeof username !== "string" || typeof displayName !== "string") return undefined;
  return { username, displayName, ...(typeof avatarUrl === "string" && { avatarUrl }) };
}

export function searchFields(snapshot: DocumentSnapshot, summary: Document["authorSummary"]) {
  return { ...(summary && { authorSummary: summary }), searchTokens: searchTokens({
    title: snapshot.get("title") ?? "",
    excerpt: snapshot.get("excerpt"),
    authorSummary: summary,
  }) };
}

export async function refreshAuthorSearch(db: Firestore, uid: string): Promise<void> {
  const profile = db.collection("users").doc(uid);
  const documents = await db.collection("documents")
    .where("ownerId", "==", uid).where("contentState", "==", "public").get();
  for (const { ref } of documents.docs) {
    await db.runTransaction(async (transaction: Transaction) => {
      const [current, document] = await transaction.getAll(profile, ref);
      if (!current || !document || document.get("contentState") !== "public" ||
          document.get("deleting") || document.get("ownerId") !== uid) return;
      const summary = authorSummary(current);
      if (summary) transaction.update(ref, searchFields(document, summary));
    });
  }
}
