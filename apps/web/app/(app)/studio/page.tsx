import type { Metadata } from "next";
import { createServerClient, getUser } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { StudioBoard } from "@/components/studio/StudioBoard";

export const metadata: Metadata = { title: "Studio · Manifest" };

export default async function StudioPage() {
  const user = await getUser();
  if (!user) redirect("/login");

  const supabase = await createServerClient();

  // ── Fetch all documents for this owner ────────────────────────────────────
  const { data: rawDocs } = await supabase
    .from("documents")
    .select("id, title, format, word_count, content_state, scheduled_publish_at, draft_token, updated_at")
    .eq("owner_id", user.id)
    .order("updated_at", { ascending: false });

  const docs = rawDocs ?? [];
  const docIds = docs.map((d) => d.id);

  // ── Engagement counts (highlights + bookmarks) for public docs ─────────────
  const [hlRes, bmRes] = docIds.length > 0
    ? await Promise.all([
        supabase.from("highlights").select("document_id").in("document_id", docIds),
        supabase.from("bookmarks").select("document_id").in("document_id", docIds),
      ])
    : [{ data: [] }, { data: [] }];

  function countByDoc(rows: { document_id: string }[]): Map<string, number> {
    const m = new Map<string, number>();
    for (const r of rows) m.set(r.document_id, (m.get(r.document_id) ?? 0) + 1);
    return m;
  }

  const hlCounts = countByDoc([...(hlRes.data ?? [])]);
  const bmCounts = countByDoc([...(bmRes.data ?? [])]);

  const studioDocs = docs.map((doc) => ({
    id:                   doc.id,
    title:                doc.title ?? "Untitled",
    format:               doc.format as "portrait" | "landscape" | "square",
    word_count:           doc.word_count,
    content_state:        doc.content_state as "private" | "draft" | "public",
    scheduled_publish_at: doc.scheduled_publish_at,
    draft_token:          doc.draft_token,
    updated_at:           doc.updated_at,
    highlights:           hlCounts.get(doc.id) ?? 0,
    bookmarks:            bmCounts.get(doc.id) ?? 0,
  }));

  return <StudioBoard docs={studioDocs} />;
}
