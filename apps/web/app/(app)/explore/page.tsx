import type { Metadata }          from "next";
import { createServerClient }      from "@/lib/supabase/server";
import { ExploreClient }           from "@/components/explore/ExploreClient";
import type { FeaturedCollection } from "@/components/explore/EditorLetterCard";
import type { CollectionSummary  } from "@/components/explore/CollectionsRow";

export const revalidate = 60;

export const metadata: Metadata = {
  title:       "Explore — Manifest",
  description: "Discover stories, essays, and pages from writers on Manifest.",
  openGraph: {
    title:       "Explore — Manifest",
    description: "Discover stories, essays, and pages from writers on Manifest.",
    type:        "website",
  },
  twitter: {
    card:        "summary",
    title:       "Explore — Manifest",
    description: "Discover stories, essays, and pages from writers on Manifest.",
  },
};

const PAGE_SIZE = 24;

export default async function ExplorePage() {
  const supabase = await createServerClient();

  // ── Parallel server fetches ────────────────────────────────────────────────
  const [docsRes, featuredRes, collectionsRes] = await Promise.all([
    // Initial document grid (most recently updated public docs)
    supabase
      .from("documents")
      .select(
        `id, title, format, word_count, page_count, cover_image_url, mood,
         created_at, updated_at,
         profiles!documents_owner_id_fkey(username, display_name, avatar_url)`
      )
      .eq("content_state", "public")
      .order("updated_at", { ascending: false })
      .limit(PAGE_SIZE + 1),

    // Editor's Letter — the is_featured collection with its first piece
    supabase
      .from("collections")
      .select(
        `id, title, tagline,
         collection_pieces(
           position, editorial_note,
           documents(
             id, title,
             profiles!documents_owner_id_fkey(username, display_name)
           )
         )`
      )
      .eq("is_featured", true)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),

    // Collections row
    supabase
      .from("collections")
      .select("id, slug, title, tagline")
      .order("created_at", { ascending: false })
      .limit(10),
  ]);

  // ── Documents ──────────────────────────────────────────────────────────────
  const rows       = docsRes.data ?? [];
  const hasMore    = rows.length > PAGE_SIZE;
  const items      = hasMore ? rows.slice(0, PAGE_SIZE) : rows;
  const nextCursor = hasMore ? (items[items.length - 1]?.updated_at ?? null) : null;

  // ── Featured collection ────────────────────────────────────────────────────
  let featuredCollection: FeaturedCollection | null = null;
  const fc = featuredRes.data;
  if (fc) {
    // Sort pieces by position, take the first
    const pieces = (fc.collection_pieces ?? []).sort(
      (a, b) => (a.position ?? 0) - (b.position ?? 0)
    );
    const firstPieceRaw = pieces[0] ?? null;

    featuredCollection = {
      id:      fc.id,
      title:   fc.title,
      tagline: fc.tagline ?? null,
      firstPiece: firstPieceRaw
        ? {
            document_id:    firstPieceRaw.documents?.id ?? "",
            editorial_note: firstPieceRaw.editorial_note ?? null,
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            documents: (firstPieceRaw.documents as any) ?? null,
          }
        : null,
    };
  }

  // ── Collections list ───────────────────────────────────────────────────────
  const collections: CollectionSummary[] = (collectionsRes.data ?? []).map((c) => ({
    id:      c.id,
    slug:    c.slug,
    title:   c.title,
    tagline: c.tagline ?? null,
  }));

  return (
    <main
      className="min-h-screen px-6 py-12 max-w-7xl mx-auto"
      style={{ background: "#14110F" }}
    >
      {/* Header */}
      <div>
        <h1
          style={{
            fontFamily: "var(--font-display)",
            fontSize:   32,
            fontWeight: 400,
            fontStyle:  "italic",
            color:      "#F2EDE3",
            lineHeight: 1.2,
          }}
        >
          Explore
        </h1>
        <p
          style={{
            marginTop:     6,
            fontFamily:    "var(--font-mono)",
            fontSize:      11,
            color:         "#5C5648",
            letterSpacing: "0.06em",
          }}
        >
          Public documents from the community
        </p>
      </div>

      {/* Client: feeds, filters, grid */}
      <ExploreClient
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        initialItems={items as any}
        initialNextCursor={nextCursor}
        featuredCollection={featuredCollection}
        collections={collections}
      />
    </main>
  );
}
