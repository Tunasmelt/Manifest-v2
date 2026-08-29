import type { Metadata } from "next";
import { redirect }        from "next/navigation";
import { createServerClient, getUser } from "@/lib/supabase/server";
import { AnthologyManager } from "@/components/anthology/AnthologyManager";

export const metadata: Metadata = { title: "Anthologies · Studio · Manifest" };

export default async function StudioAnthologiesPage() {
  const user = await getUser();
  if (!user) redirect("/login");

  const supabase = await createServerClient();

  // ── Fetch anthologies with their entries ──────────────────────────────────
  const { data: rawAnthologies } = await supabase
    .from("anthologies")
    .select(`
      id, owner_id, title, tagline, cover_image_url, content_state, created_at, updated_at,
      anthology_entries (
        id, document_id, position, chapter_title, chapter_note
      )
    `)
    .eq("owner_id", user.id)
    .order("updated_at", { ascending: false });

  // ── Fetch all documents owned by user (for the "add doc" selector) ─────────
  const { data: rawDocs } = await supabase
    .from("documents")
    .select("id, title, format, content_state, word_count")
    .eq("owner_id", user.id)
    .order("updated_at", { ascending: false });

  // ── Normalize owned docs first so we can look up by id ───────────────────
  const ownedDocs = (rawDocs ?? []).map((d) => ({
    id:            d.id,
    title:         d.title ?? "Untitled",
    format:        (d.format ?? "portrait") as "portrait" | "landscape" | "square",
    content_state: (d.content_state ?? "private") as "private" | "draft" | "public",
    word_count:    d.word_count ?? 0,
  }));

  const docById = new Map(ownedDocs.map((d) => [d.id, d]));

  // ── Normalize anthologies ─────────────────────────────────────────────────
  const anthologies = (rawAnthologies ?? []).map((a) => {
    const entriesRaw = Array.isArray(a.anthology_entries)
      ? a.anthology_entries
      : a.anthology_entries
        ? [a.anthology_entries]
        : [];

    const entries = entriesRaw
      .map((e) => ({
        id:            e.id,
        anthology_id:  a.id,
        document_id:   e.document_id,
        position:      e.position,
        chapter_title: e.chapter_title ?? null,
        chapter_note:  e.chapter_note  ?? null,
        document:      docById.get(e.document_id) ?? null,
      }))
      .sort((x, y) => x.position - y.position);

    return {
      id:              a.id,
      owner_id:        a.owner_id,
      title:           a.title,
      tagline:         a.tagline         ?? null,
      cover_image_url: a.cover_image_url ?? null,
      content_state:   a.content_state   as "private" | "draft" | "public",
      created_at:      a.created_at,
      updated_at:      a.updated_at,
      entries,
    };
  });

  return <AnthologyManager anthologies={anthologies} ownedDocs={ownedDocs} />;
}
