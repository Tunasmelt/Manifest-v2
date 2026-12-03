import type { Metadata } from "next";
import { redirect }        from "next/navigation";
import { createServerClient, getUser } from "@/lib/supabase/server";
import { AnthologyManager } from "@/components/anthology/AnthologyManager";

import { hasFirebaseDiscovery } from "@manifest/db/explore";
import { DocumentSchema } from "@manifest/types";
import { currentAccount, firebaseDb } from "@/lib/server/firebase";
import { listOwnedAnthologies } from "../../../../../../functions/src/anthologies";

export const metadata: Metadata = { title: "Anthologies · Studio · Manifest" };

export default async function StudioAnthologiesPage() {
  if (hasFirebaseDiscovery()) {
    const account = await currentAccount();
    if (!account) redirect("/login");
    const db = firebaseDb();
    const [volumes, snapshots] = await Promise.all([
      listOwnedAnthologies(db, account.uid),
      db.collection("documents").where("ownerId", "==", account.uid).get(),
    ]);
    const ownedDocs = snapshots.docs.flatMap(snapshot => {
      if (snapshot.get("deleting")) return [];
      const result = DocumentSchema.safeParse(snapshot.data());
      if (!result.success) return [];
      const { id, title, format, contentState, wordCount, updatedAt } = result.data;
      return [{ id, title, format, content_state: contentState, word_count: wordCount, updatedAt }];
    }).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    const docById = new Map(ownedDocs.map(doc => [doc.id, doc]));
    const anthologies = volumes.map(volume => ({
      id: volume.id, owner_id: volume.ownerId, title: volume.title, tagline: volume.tagline ?? null,
      cover_image_url: volume.coverImageUrl ?? null, content_state: volume.contentState,
      created_at: volume.createdAt, updated_at: volume.updatedAt,
      entries: volume.entries.map(entry => ({
        id: entry.documentId, anthology_id: volume.id, document_id: entry.documentId,
        position: entry.position, chapter_title: entry.chapterTitle ?? null, chapter_note: entry.chapterNote ?? null,
        document: docById.get(entry.documentId) ?? null,
      })),
    }));
    return <AnthologyManager anthologies={anthologies} ownedDocs={ownedDocs} firebase />;
  }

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
