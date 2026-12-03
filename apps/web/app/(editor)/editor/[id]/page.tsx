import { listCollaborators } from "../../../../../../functions/src/collaborators";
import { readDraftToken } from "../../../../../../functions/src/drafts";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { EditorShell } from "@/components/editor/EditorShell";
import { currentAccount, firebaseDb } from "@/lib/server/firebase";
import { isNeonEditorPreview, webNeonEditor } from "@/lib/server/neon-editor";
import { DbError } from "../../../../../../packages/db/src/errors";
import { readEditableDocument } from "../../../../../../functions/src/documents";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const account = await currentAccount();
  if (!account) return { title: "Editor · Manifest" };
  const result = await loadEditor(account, id);
  return { title: result.document.title };
}

export default async function EditorPage({ params }: Props) {
  const { id } = await params;

  const account = await currentAccount();
  if (!account) redirect("/login");
  const preview = isNeonEditorPreview();
  const { document, pages } = await loadEditor(account, id);
  const canPublish = !preview && document.ownerId === account.uid;
  const [token, collaborators] = canPublish ? await Promise.all([
    readDraftToken(firebaseDb(), account.uid, id),
    listCollaborators(firebaseDb(), account.uid, id),
  ]) : [null, []];
  return (
    <EditorShell
      key={`${account.uid}:${id}`}
      viewerUid={preview ? "neon:" + account.uid : account.uid}
      preview={preview}
      document={{
        id: document.id,
        title: document.title,
        format: document.format,
        typography_preset: document.typographyPreset,
        content_state: document.contentState,
        scheduled_publish_at: document.scheduledPublishAt ?? null,
        draft_token: token,
        published_at: document.publishedAt ?? null,
      }}
      initialPages={pages}
      canPublish={canPublish}
      {...(canPublish && { collaborators })}
    />
  );
}

async function loadEditor(account: NonNullable<Awaited<ReturnType<typeof currentAccount>>>, id: string) {
  try {
    return await (isNeonEditorPreview()
      ? webNeonEditor(account, { kind: "open", documentId: id })
      : readEditableDocument(firebaseDb(), account.uid, id));
  } catch (error) {
    if (error instanceof DbError && ["forbidden", "not-found", "invalid", "conflict"].includes(error.kind)) notFound();
    throw error;
  }
}
