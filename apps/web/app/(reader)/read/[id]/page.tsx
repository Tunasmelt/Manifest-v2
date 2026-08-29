import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createServerClient, getUser } from "@/lib/supabase/server";
import { ReaderShell } from "@/components/reader/ReaderShell";
import { AnthologyChapterNav } from "@/components/anthology/AnthologyChapterNav";
import type { Database } from "@manifest/db/types";
import type { PollData } from "@/components/reader/ChapterPoll";

type Highlight = Database["public"]["Tables"]["highlights"]["Row"];

type Props = {
  params:       Promise<{ id: string }>;
  searchParams: Promise<{ token?: string; anthology?: string }>;
};

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { id }    = await params;
  const { token } = await searchParams;
  const supabase  = await createServerClient();
  const user      = await getUser();

  const { data } = await supabase
    .from("documents")
    .select(`
      title,
      content_state,
      draft_token,
      owner_id,
      cover_image_url,
      profiles:owner_id ( display_name, username )
    `)
    .eq("id", id)
    .single();

  if (!data) return { title: "Manifest" };

  const isOwner   = !!user && user.id === data.owner_id;
  const tokenOk   = token && data.draft_token && token === data.draft_token;

  if (data.content_state === "private" && !isOwner) return { title: "Manifest" };
  if (data.content_state === "draft"   && !isOwner && !tokenOk) return { title: "Manifest" };

  const isPublic  = data.content_state === "public";
  const title     = data.title ?? "Untitled";
  const profile   = Array.isArray(data.profiles) ? data.profiles[0] : data.profiles;
  const authorName = profile?.display_name ?? profile?.username ?? "Anonymous";
  const description = `Read "${title}" by ${authorName} on Manifest.`;

  const images = data.cover_image_url
    ? [{ url: data.cover_image_url, width: 1200, height: 630, alt: title }]
    : [];

  return {
    title,
    description,
    robots: isPublic ? "index,follow" : "noindex,nofollow",
    openGraph: {
      title,
      description,
      type: "article",
      ...(images.length > 0 ? { images } : {}),
    },
    twitter: {
      card:        images.length > 0 ? "summary_large_image" : "summary",
      title,
      description,
      ...(images[0] ? { images: [images[0].url] } : {}),
    },
  };
}

export default async function ReaderPage({ params, searchParams }: Props) {
  const { id }                     = await params;
  const { token, anthology: anthId } = await searchParams;
  const supabase  = await createServerClient();
  const user      = await getUser();

  // Set draft token in Postgres session for RLS policy
  if (token) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (supabase as any).rpc("set_draft_token", { token_value: token });
  }

  // Fetch document
  const { data: doc } = await supabase
    .from("documents")
    .select("*")
    .eq("id", id)
    .single();

  if (!doc) notFound();

  // ── Access control ──────────────────────────────────────────────────────────
  const isOwner  = !!user && user.id === doc.owner_id;

  if (doc.content_state === "private" && !isOwner) notFound();

  if (doc.content_state === "draft") {
    const tokenOk = token && doc.draft_token && token === doc.draft_token;
    if (!isOwner && !tokenOk) notFound();
  }

  // ── Fetch pages ─────────────────────────────────────────────────────────────
  const { data: pages } = await supabase
    .from("pages")
    .select("*")
    .eq("document_id", id)
    .order("position", { ascending: true });

  // ── Fetch highlights for this user (empty array if unauthenticated) ─────────
  let initialHighlights: Highlight[] = [];
  if (user) {
    const { data: hl } = await supabase
      .from("highlights")
      .select("*")
      .eq("user_id", user.id)
      .eq("document_id", id);
    initialHighlights = (hl ?? []) as Highlight[];
  }

  // ── Fetch all-reader highlight passages for TopHighlights (public docs only) ─
  // We only need selected_text — no user IDs, no offsets.
  let allHighlightPassages: string[] = [];
  if (doc.content_state === "public") {
    const { data: allHl } = await supabase
      .from("highlights")
      .select("selected_text")
      .eq("document_id", id);
    allHighlightPassages = (allHl ?? []).map((h) => h.selected_text).filter(Boolean);
  }

  // ── Fetch bookmark status ───────────────────────────────────────────────────
  let isBookmarked = false;
  if (user) {
    const { data: bm } = await supabase
      .from("bookmarks")
      .select("id")
      .eq("user_id", user.id)
      .eq("document_id", id)
      .maybeSingle();
    isBookmarked = !!bm;
  }

  // ── Fetch polls (public docs only — no polls during private preview) ─────────
  let initialPolls: PollData[] = [];
  if (doc.content_state === "public") {
    const { data: pollRows } = await supabase
      .from("chapter_polls")
      .select(`id, question, after_page_index, poll_options(id, label, position)`)
      .eq("document_id", id)
      .order("after_page_index", { ascending: true });

    if (pollRows && pollRows.length > 0) {
      const pollIds = pollRows.map((p) => p.id);

      const [votesRes, myVotesRes] = await Promise.all([
        supabase.from("poll_votes").select("poll_id, option_id").in("poll_id", pollIds),
        user
          ? supabase.from("poll_votes").select("poll_id, option_id").in("poll_id", pollIds).eq("user_id", user.id)
          : Promise.resolve({ data: [] }),
      ]);

      const voteCounts: Record<string, number> = {};
      for (const v of votesRes.data ?? []) {
        voteCounts[v.option_id] = (voteCounts[v.option_id] ?? 0) + 1;
      }
      const myVotes: Record<string, string> = {};
      for (const v of (myVotesRes as { data: { poll_id: string; option_id: string }[] | null }).data ?? []) {
        myVotes[v.poll_id] = v.option_id;
      }

      initialPolls = pollRows.map((p) => ({
        id:               p.id,
        question:         p.question,
        after_page_index: p.after_page_index,
        myVotedOption:    myVotes[p.id] ?? null,
        options: [...(p.poll_options ?? [])]
          .sort((a, b) => a.position - b.position)
          .map((o) => ({ id: o.id, label: o.label, votes: voteCounts[o.id] ?? 0 })),
      }));
    }
  }

  // ── Anthology chapter context ────────────────────────────────────────────────
  type ChapterItem = {
    documentId:   string;
    chapterTitle: string | null;
    docTitle:     string;
    position:     number;
  };

  let anthologyTitle: string | null = null;
  let anthologyChapters: ChapterItem[] = [];

  if (anthId) {
    const { data: anthData } = await supabase
      .from("anthologies")
      .select(`
        id, title,
        anthology_entries (
          document_id, position, chapter_title,
          documents ( id, title )
        )
      `)
      .eq("id", anthId)
      .maybeSingle();

    if (anthData) {
      anthologyTitle = anthData.title;
      const entriesRaw = Array.isArray(anthData.anthology_entries)
        ? anthData.anthology_entries
        : anthData.anthology_entries
          ? [anthData.anthology_entries]
          : [];

      anthologyChapters = entriesRaw
        .flatMap((e) => {
          const docRaw = Array.isArray(e.documents) ? e.documents[0] : e.documents;
          if (!docRaw?.id) return [];
          return [{
            documentId:   e.document_id,
            chapterTitle: e.chapter_title ?? null,
            docTitle:     docRaw.title ?? "Untitled",
            position:     e.position,
          }];
        })
        .sort((a, b) => a.position - b.position);
    }
  }

  const showAnthologyNav = !!anthId && !!anthologyTitle && anthologyChapters.length > 0;

  return (
    <>
      <ReaderShell
        document={doc}
        pages={pages ?? []}
        isOwner={isOwner}
        draftToken={doc.draft_token ?? null}
        userId={user?.id ?? null}
        initialHighlights={initialHighlights ?? []}
        isBookmarked={isBookmarked}
        initialPolls={initialPolls}
        allHighlightPassages={allHighlightPassages}
      />
      {showAnthologyNav && (
        <AnthologyChapterNav
          anthologyId={anthId!}
          anthologyTitle={anthologyTitle!}
          currentDocId={id}
          chapters={anthologyChapters}
        />
      )}
    </>
  );
}
