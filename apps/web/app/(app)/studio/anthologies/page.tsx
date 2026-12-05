import type { Metadata } from "next";
import { redirect }        from "next/navigation";
import { AnthologyManager } from "@/components/anthology/AnthologyManager";

import type { Document } from "@manifest/types";
import type { NeonDocumentCursor } from "@manifest/db/neon-editor";
import { currentAccount } from "@/lib/server/auth";
import { webNeonAnthology, webNeonEditor } from "@/lib/server/neon-editor";

// FEAT-012 (ADR-008): anthologies come from POST /editor/anthology and the owned documents from the editor's list command.

export const metadata: Metadata = { title: "Anthologies · Studio · Manifest" };

async function ownedDocuments(): Promise<Document[]> {
  const documents: Document[] = [];
  let cursor: NeonDocumentCursor | undefined;
  do {
    const { items, nextCursor } = await webNeonEditor({ kind: "list", ...(cursor && { cursor }) });
    documents.push(...items);
    cursor = nextCursor ?? undefined;
  } while (cursor);
  return documents;
}

export default async function StudioAnthologiesPage() {
  const account = await currentAccount();
  if (!account) redirect("/login");
  const [volumes, documents] = await Promise.all([
    webNeonAnthology({ kind: "anthologies" }),
    ownedDocuments(),
  ]);
  const ownedDocs = documents.map(({ id, title, format, contentState, wordCount, updatedAt }) => ({
    id, title, format, content_state: contentState, word_count: wordCount, updatedAt,
  }));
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
