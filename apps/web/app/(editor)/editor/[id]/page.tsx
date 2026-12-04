import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { EditorShell } from "@/components/editor/EditorShell";
import { currentAccount } from "@/lib/server/auth";
import { webNeonEditor } from "@/lib/server/neon-editor";
import { DbError } from "../../../../../../packages/db/src/errors";

// FEAT-017: the editor opens documents through the Neon editor only. Collaborators, draft links,
// publishing, image zones and polls stay hidden until their Phase 8 steps.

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
  return (
    <EditorShell
      key={`${account.uid}:${id}`}
      viewerUid={"neon:" + account.uid}
      preview
      document={{
        id: document.id,
        title: document.title,
        format: document.format,
        typography_preset: document.typographyPreset,
        content_state: document.contentState,
        scheduled_publish_at: document.scheduledPublishAt ?? null,
        draft_token: null,
        published_at: document.publishedAt ?? null,
      }}
      initialPages={pages}
      canPublish={false}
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
