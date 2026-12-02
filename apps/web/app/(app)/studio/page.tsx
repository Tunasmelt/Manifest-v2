import Link from "next/link";
import { DocumentSchema } from "@manifest/types";
import { currentAccount, firebaseDb } from "@/lib/server/firebase";
import { listSharedDocuments } from "../../../../../functions/src/collaborators";
import { readDraftToken } from "../../../../../functions/src/drafts";
import type { Metadata } from "next";
import { createServerClient, getUser } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { StudioBoard } from "@/components/studio/StudioBoard";

export const metadata: Metadata = { title: "Studio · Manifest" };

export default async function StudioPage() {
  const account = await currentAccount();
  if (account) {
    const db = firebaseDb();
    const [owned, shared] = await Promise.all([
      db.collection("documents").where("ownerId", "==", account.uid).orderBy("updatedAt", "desc").get(),
      listSharedDocuments(db, account.uid),
    ]);
    const ownedDocuments = owned.docs.flatMap((snapshot) => {
      const parsed = DocumentSchema.safeParse(snapshot.data());
      return parsed.success && !snapshot.get("deleting") ? [parsed.data] : [];
    });
    const docs = await Promise.all(ownedDocuments.map(async (document) => ({
      id: document.id,
      title: document.title,
      format: document.format,
      word_count: document.wordCount,
      content_state: document.contentState,
      scheduled_publish_at: document.scheduledPublishAt ?? null,
      draft_token: document.contentState === "draft" ? await readDraftToken(db, account.uid, document.id) : null,
      updated_at: document.updatedAt,
      highlights: 0,
      bookmarks: 0,
    })));

    return (
      <>
        <section className="mx-auto max-w-6xl px-6 pt-6" aria-labelledby="shared-documents">
          <h2 id="shared-documents" className="mb-2 text-lg font-medium">Shared with me</h2>
          {shared.length === 0 ? <p className="text-sm text-muted">No shared documents yet.</p> : (
            <ul className="flex flex-wrap gap-x-5 gap-y-2">
              {shared.map(({ document, role }) => (
                <li key={document.id} className="text-sm">
                  <Link href={(role === "editor" ? "/editor/" : "/read/") + document.id} className="underline">{document.title}</Link>
                  <span className="ml-2 text-muted">{role}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
        <StudioBoard docs={docs} />
      </>
    );
  }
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
