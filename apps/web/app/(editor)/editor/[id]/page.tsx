import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { EditorShell } from "@/components/editor/EditorShell";
import { currentAccount } from "@/lib/server/auth";
import { webNeonEditor } from "@/lib/server/neon-editor";
import { DbError } from "../../../../../../packages/db/src/errors";

// FEAT-005/FEAT-017: the editor opens documents through the Neon editor only. The full canvas
// (text, image zone, quote, highlight) is on; EditorShell keeps later Phase 8 features hidden.
// FEAT-007: publishing is on, through the Neon editor's publication commands.

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const account = await currentAccount();
  if (!account) return { title: "Editor · Manifest" };
  const result = await loadEditor(id);
  return { title: result.document.title };
}

export default async function EditorPage({ params }: Props) {
  const { id } = await params;

  const account = await currentAccount();
  if (!account) redirect("/login");
  const { document, pages } = await loadEditor(id);
  const isOwner = document.ownerId === account.uid;
  // FEAT-008: only the owner manages collaborators; a failed list hides the controls.
  const collaborators = isOwner
    ? await webNeonEditor({ kind: "collaborators", documentId: document.id }).catch(() => null)
    : null;
  return (
    <EditorShell
      key={`${account.uid}:${id}`}
      viewerUid={"neon:" + account.uid}
      document={{
        id: document.id,
        title: document.title,
        format: document.format,
        typography_preset: document.typographyPreset,
      }}
      initialPages={pages}
      collaborators={collaborators}
      publication={isOwner ? {
        contentState: document.contentState,
        draftToken: document.draftToken ?? null,
        scheduledPublishAt: document.scheduledPublishAt ?? null,
        publishedAt: document.publishedAt ?? null,
      } : null}
    />
  );
}

async function loadEditor(id: string) {
  try {
    return await webNeonEditor({ kind: "open", documentId: id });
  } catch (error) {
    if (error instanceof DbError && ["forbidden", "not-found", "invalid", "conflict"].includes(error.kind)) notFound();
    throw error;
  }
}
