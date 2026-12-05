import { cache } from "react";
import { readerHighlightRow } from "@manifest/db/highlights";
import { pollRow } from "@manifest/db/interactions";
import { readAnthology } from "../../../../../../functions/src/anthologies";
import { currentAccount as firebaseAccount, firebaseDb } from "@/lib/server/firebase";
import { currentAccount as neonAccount } from "@/lib/server/auth";
import { webNeonEditor, webNeonInteract, webNeonRead } from "@/lib/server/neon-editor";
import { DbError } from "../../../../../../packages/db/src/errors";
import { DocumentSchema } from "@manifest/types";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ReaderShell } from "@/components/reader/ReaderShell";
import { AnthologyChapterNav } from "@/components/anthology/AnthologyChapterNav";

// FEAT-008 (ADR-008): the document and its pages load from the Neon editor (POST /editor/read),
// signed out included. FEAT-009 ISS-1: highlights, bookmark and progress (reader state) come from the
// Neon editor for a signed-in reader. FEAT-011 ISS-1: polls come from POST /editor/interact.
// Anthologies stay on Firebase until Phase 8 step 13 (FEAT-012); a failure in either leaves them empty
// instead of stopping the reader.

type Props = {
  params:       Promise<{ id: string }>;
  searchParams: Promise<{ token?: string; anthology?: string }>;
};

const loadReader = cache(async (id: string, token: string | undefined) => {
  if (!DocumentSchema.shape.id.safeParse(id).success) return null;
  try {
    const [content, account] = await Promise.all([
      webNeonRead(id, token),
      neonAccount().catch(() => null),
    ]);
    return { content, uid: account?.uid ?? null, isOwner: account !== null && account.uid === content.document.ownerId };
  } catch (error) {
    if (!(error instanceof DbError)) throw error;
    if (error.kind === "not-found" || error.kind === "forbidden" || error.kind === "invalid") return null;
    throw error;
  }
});

// The Firebase reader's uid for highlights and reader state; draft-link readers have none.
const firebaseReaderUid = cache(async (token: string | undefined) => {
  if (token !== undefined) return undefined;
  return (await firebaseAccount().catch(() => null))?.uid;
});

async function quietly<T>(work: () => Promise<T>): Promise<T | null> {
  try {
    return await work();
  } catch {
    return null;
  }
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { id }    = await params;
  const { token } = await searchParams;
  const reader = await loadReader(id, token);
  if (!reader) return { title: "Manifest", robots: { index: false, follow: false }, referrer: "no-referrer" };
  const { document } = reader.content;
  return {
    title: document.title,
    robots: { index: document.contentState === "public", follow: document.contentState === "public" },
    referrer: "no-referrer",
  };
}

export default async function ReaderPage({ params, searchParams }: Props) {
  const { id }                     = await params;
  const { token, anthology: anthId } = await searchParams;
  const reader = await loadReader(id, token);
  if (!reader) notFound();
  const { document, pages } = reader.content;
  const readerUid = await firebaseReaderUid(token);
  // Draft-link readers keep no reader state.
  const neonReaderUid = token === undefined ? reader.uid : null;
  const [activity, polls, anthology] = await Promise.all([
    neonReaderUid ? quietly(() => webNeonEditor({ kind: "readerState", documentId: id })) : null,
    document.contentState === "public" ? quietly(() => webNeonInteract({ kind: "polls", documentId: id })) : [],
    token === undefined && anthId && DocumentSchema.shape.id.safeParse(anthId).success
      ? quietly(() => readAnthology(firebaseDb(), anthId, readerUid)) : null,
  ]);
  return (
    <>
      <ReaderShell
        document={{ id: document.id, title: document.title, content_state: document.contentState,
          typography_preset: document.typographyPreset, format: document.format }}
        pages={pages}
        isOwner={reader.isOwner}
        draftToken={null}
        userId={neonReaderUid ?? readerUid ?? null}
        initialHighlights={activity?.highlights.map(readerHighlightRow) ?? []}
        isBookmarked={activity?.bookmarked ?? false}
        initialPage={activity?.pageNumber ?? 1}
        initialPolls={polls?.map(pollRow) ?? []}
      />
      {anthology?.entries.some(entry => entry.documentId === id) && (
        <AnthologyChapterNav
          anthologyId={anthology.id}
          anthologyTitle={anthology.title}
          currentDocId={id}
          chapters={anthology.entries.map(entry => ({
            documentId: entry.documentId, chapterTitle: entry.chapterTitle ?? null,
            docTitle: entry.document.title, position: entry.position,
          }))}
        />
      )}
    </>
  );
}
