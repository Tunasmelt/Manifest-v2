import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { createServerClient, getUser } from "@/lib/supabase/server";
import { EditorShell } from "@/components/editor/EditorShell";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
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
      document={doc}
      initialPages={pages ?? []}
    />
  );
}
