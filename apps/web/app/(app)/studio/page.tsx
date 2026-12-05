import Link from "next/link";
import { readStudio } from "../../../../../functions/src/studio";
import { currentAccount, firebaseDb } from "@/lib/server/firebase";
import { webNeonEditor, type SharedDocument } from "@/lib/server/neon-editor";
import type { NeonDocumentCursor } from "@manifest/db/neon-editor";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { StudioBoard } from "@/components/studio/StudioBoard";

export const metadata: Metadata = { title: "Studio · Manifest" };

// FEAT-008 (ADR-008): draft tokens and the shared list come from the Neon editor; a failed
// Neon read leaves the board without draft links or shared documents instead of failing it.
async function neonDraftTokens(): Promise<Map<string, string>> {
  const tokens = new Map<string, string>();
  let cursor: NeonDocumentCursor | undefined;
  try {
    do {
      const { items, nextCursor } = await webNeonEditor({ kind: "list", ...(cursor && { cursor }) });
      for (const document of items) {
        if (document.contentState === "draft" && document.draftToken) tokens.set(document.id, document.draftToken);
      }
      cursor = nextCursor ?? undefined;
    } while (cursor);
  } catch {
    // Keep the tokens read so far.
  }
  return tokens;
}

export default async function StudioPage() {
  const account = await currentAccount();
  if (!account) redirect("/login");
  const [groups, shared, draftTokens] = await Promise.all([
    readStudio(firebaseDb(), account.uid),
    webNeonEditor({ kind: "shared" }).catch((): SharedDocument[] => []),
    neonDraftTokens(),
  ]);
  const ownedDocuments = Object.values(groups).flat().sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
  const docs = ownedDocuments.map((document) => ({
    id: document.id,
    title: document.title,
    format: document.format,
    word_count: document.wordCount,
    content_state: document.contentState,
    scheduled_publish_at: document.scheduledPublishAt ?? null,
    draft_token: document.contentState === "draft" ? draftTokens.get(document.id) ?? null : null,
    updated_at: document.updatedAt,
    highlights: document.highlightCount ?? 0,
    bookmarks: document.bookmarkCount ?? 0,
  }));

  return (
    <>
      <section className="mx-auto max-w-6xl px-6 pt-6" aria-labelledby="shared-documents">
        <h2 id="shared-documents" className="mb-2 text-lg font-medium">Shared with me</h2>
        {shared.length === 0 ? <p className="text-sm text-muted">No shared documents yet.</p> : (
          <ul className="flex flex-wrap gap-x-5 gap-y-2">
            {shared.map(({ document, role }) => (
              <li key={document.id} className="text-sm">
                <Link href={(role === "editor" ? "/editor/" : "/read/") + document.id} className="underline">{document.title}</Link>
                <span className="ml-2 text-muted">{role}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <StudioBoard docs={docs} />
    </>
  );
}
