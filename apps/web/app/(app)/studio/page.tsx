import Link from "next/link";
import { readStudio } from "../../../../../functions/src/studio";
import { currentAccount, firebaseDb } from "@/lib/server/firebase";
import { listSharedDocuments } from "../../../../../functions/src/collaborators";
import { readDraftToken } from "../../../../../functions/src/drafts";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { StudioBoard } from "@/components/studio/StudioBoard";

export const metadata: Metadata = { title: "Studio · Manifest" };

export default async function StudioPage() {
  const account = await currentAccount();
  if (!account) redirect("/login");
  const db = firebaseDb();
  const [groups, shared] = await Promise.all([
    readStudio(db, account.uid),
    listSharedDocuments(db, account.uid),
  ]);
  const ownedDocuments = Object.values(groups).flat().sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
  const docs = await Promise.all(ownedDocuments.map(async (document) => ({
    id: document.id,
    title: document.title,
    format: document.format,
    word_count: document.wordCount,
    content_state: document.contentState,
    scheduled_publish_at: document.scheduledPublishAt ?? null,
    draft_token: document.contentState === "draft" ? await readDraftToken(db, account.uid, document.id) : null,
    updated_at: document.updatedAt,
    highlights: document.highlightCount ?? 0,
    bookmarks: document.bookmarkCount ?? 0,
  })));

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
