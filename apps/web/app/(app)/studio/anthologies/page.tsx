import type { Metadata } from "next";
import { redirect }        from "next/navigation";
import { AnthologyManager } from "@/components/anthology/AnthologyManager";

import { DocumentSchema } from "@manifest/types";
import { currentAccount, firebaseDb } from "@/lib/server/firebase";
import { listOwnedAnthologies } from "../../../../../../functions/src/anthologies";

export const metadata: Metadata = { title: "Anthologies · Studio · Manifest" };

export default async function StudioAnthologiesPage() {
  const account = await currentAccount();
  if (!account) redirect("/login");
  const db = firebaseDb();
  const [volumes, snapshots] = await Promise.all([
    listOwnedAnthologies(db, account.uid),
    db.collection("documents").where("ownerId", "==", account.uid).get(),
  ]);
  const ownedDocs = snapshots.docs.flatMap(snapshot => {
    if (snapshot.get("deleting")) return [];
    const result = DocumentSchema.safeParse(snapshot.data());
    if (!result.success) return [];
    const { id, title, format, contentState, wordCount, updatedAt } = result.data;
    return [{ id, title, format, content_state: contentState, word_count: wordCount, updatedAt }];
  }).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const docById = new Map(ownedDocs.map(doc => [doc.id, doc]));
  const anthologies = volumes.map(volume => ({
    id: volume.id, owner_id: volume.ownerId, title: volume.title, tagline: volume.tagline ?? null,
    cover_image_url: volume.coverImageUrl ?? null, content_state: volume.contentState,
    created_at: volume.createdAt, updated_at: volume.updatedAt,
    entries: volume.entries.map(entry => ({
      id: entry.documentId, anthology_id: volume.id, document_id: entry.documentId,
      position: entry.position, chapter_title: entry.chapterTitle ?? null, chapter_note: entry.chapterNote ?? null,
      document: docById.get(entry.documentId) ?? null,
    })),
  }));
  return <AnthologyManager anthologies={anthologies} ownedDocs={ownedDocs} />;
}
