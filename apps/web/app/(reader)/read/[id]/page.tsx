import { cache } from "react";
import { readerHighlightRow } from "@manifest/db/highlights";
import { pollRow } from "@manifest/db/interactions";
import { listPolls } from "../../../../../../functions/src/counters";
import { readAnthology } from "../../../../../../functions/src/anthologies";
import { readReaderState } from "../../../../../../functions/src/reader";
import { currentAccount, firebaseDb } from "@/lib/server/firebase";
import { DbError } from "../../../../../../packages/db/src/errors";
import { DocumentSchema } from "@manifest/types";
import { readDocumentForReader, readDraftByToken } from "../../../../../../functions/src/drafts";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ReaderShell } from "@/components/reader/ReaderShell";
import { AnthologyChapterNav } from "@/components/anthology/AnthologyChapterNav";


type Props = {
  params:       Promise<{ id: string }>;
  searchParams: Promise<{ token?: string; anthology?: string }>;
};

const loadFirebaseReader = cache(async (id: string, token: string | undefined) => {
  if (!DocumentSchema.shape.id.safeParse(id).success) return null;
  const account = await currentAccount();
  const db = firebaseDb();
  try {
    const content = token === undefined
      ? await readDocumentForReader(db, id, account?.uid)
      : await readDraftByToken(db, id, token);
    return { content, isOwner: account?.uid === content.document.ownerId, readerUid: token === undefined ? account?.uid : undefined };
  } catch (error) {
    if (!(error instanceof DbError)) throw error;
    if (error.kind === "not-found" || error.kind === "forbidden") return null;
    throw error;
  }
});
export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { id }    = await params;
  const { token } = await searchParams;
  const firebase = await loadFirebaseReader(id, token);
  if (!firebase) return { title: "Manifest", robots: { index: false, follow: false }, referrer: "no-referrer" };
  const { document } = firebase.content;
  return {
    title: document.title,
    robots: { index: document.contentState === "public", follow: document.contentState === "public" },
    referrer: "no-referrer",
  };
}

export default async function ReaderPage({ params, searchParams }: Props) {
  const { id }                     = await params;
  const { token, anthology: anthId } = await searchParams;
  const firebase = await loadFirebaseReader(id, token);
  if (!firebase) notFound();
  const { document, pages } = firebase.content;
  const [activity, polls, anthology] = await Promise.all([
    firebase.readerUid ? readReaderState(firebaseDb(), firebase.readerUid, id) : null,
    document.contentState === "public" ? listPolls(firebaseDb(), id, firebase.readerUid).catch(error => {
      if (error instanceof DbError && (error.kind === "forbidden" || error.kind === "not-found")) return null;
      throw error;
    }) : [],
    token === undefined && anthId && DocumentSchema.shape.id.safeParse(anthId).success
      ? readAnthology(firebaseDb(), anthId, firebase.readerUid).catch(error => {
        if (error instanceof DbError && error.kind === "not-found") return null;
        throw error;
      }) : null,
  ]);
  return (
    <>
      <ReaderShell
        document={{ id: document.id, title: document.title, content_state: document.contentState,
          typography_preset: document.typographyPreset, format: document.format }}
        pages={pages}
        isOwner={firebase.isOwner ?? false}
        draftToken={null}
        userId={firebase.readerUid ?? null}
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
