import { listCollaborators } from "../../../../../../functions/src/collaborators";
import { readDraftToken } from "../../../../../../functions/src/drafts";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { createServerClient, getUser } from "@/lib/supabase/server";
import { EditorShell } from "@/components/editor/EditorShell";
import { currentAccount, firebaseDb } from "@/lib/server/firebase";
import { DbError } from "../../../../../../packages/db/src/errors";
import { readEditableDocument } from "../../../../../../functions/src/documents";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const account = await currentAccount();
  if (account) {
    const result = await loadFirebaseEditor(account.uid, id);
    return { title: result.document.title };
  }
  const supabase = await createServerClient();
  const { data } = await supabase
    .from("documents")
    .select("title")
    .eq("id", id)
    .single();
  return { title: data?.title ?? "Editor" };
}

export default async function EditorPage({ params }: Props) {
  const { id } = await params;

  const account = await currentAccount();
  if (account) {
    const { document, pages } = await loadFirebaseEditor(account.uid, id);
    const isOwner = document.ownerId === account.uid;
    const [token, collaborators] = isOwner ? await Promise.all([
      readDraftToken(firebaseDb(), account.uid, id),
      listCollaborators(firebaseDb(), account.uid, id),
    ]) : [null, []];
    return (
      <EditorShell
        key={id}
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
        canPublish={isOwner}
        {...(isOwner && { collaborators })}
      />
    );
  }

  const user = await getUser();
  if (!user) redirect("/login");

  const supabase = await createServerClient();

  // Fetch document
  const { data: doc, error: docError } = await supabase
    .from("documents")
    .select("*")
    .eq("id", id)
    .eq("owner_id", user.id) // only owner can edit
    .single();

  if (docError || !doc) notFound();

  // Fetch pages ordered by position
  const { data: pages } = await supabase
    .from("pages")
    .select("*")
    .eq("document_id", id)
    .order("position", { ascending: true });

  return (
    <EditorShell
      key={id}
      document={doc}
      initialPages={pages ?? []}
    />
  );
}

async function loadFirebaseEditor(uid: string, id: string) {
  try {
    return await readEditableDocument(firebaseDb(), uid, id);
  } catch (error) {
    if (error instanceof DbError && ["forbidden", "not-found", "invalid", "conflict"].includes(error.kind)) notFound();
    throw error;
  }
}
