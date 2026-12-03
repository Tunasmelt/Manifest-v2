import { discoveryCard } from "@manifest/db/explore";
import { currentAccount, firebaseDb } from "@/lib/server/firebase";
import { getCollection, listExplore } from "../../../../../functions/src/discovery";
import type { Metadata }          from "next";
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
  const db = firebaseDb();
  const [page, rows, account] = await Promise.all([
    listExplore(db, { pageSize: PAGE_SIZE }),
    db.collection("collections").limit(10).get(),
    currentAccount(),
  ]);
  const collections: CollectionSummary[] = rows.docs.flatMap((row) => {
    const { title, tagline } = row.data();
    return typeof title === "string" ? [{ id: row.id, slug: row.id, title, tagline: typeof tagline === "string" ? tagline : null }] : [];
  });
  const featured = rows.docs.find((row) => row.get("isFeatured") === true && typeof row.get("title") === "string");
  let featuredCollection: FeaturedCollection | null = null;
  if (featured) {
    const collection = await getCollection(db, featured.id);
    const entry = collection.entries[0];
    const first = entry && discoveryCard(entry.document);
    featuredCollection = {
      id: collection.slug, title: collection.title, tagline: collection.tagline ?? null,
      firstPiece: first ? { document_id: first.id, editorial_note: entry.note ?? null, documents: first } : null,
    };
  }
  const cursor = page.nextCursor && Buffer.from(JSON.stringify({ ts: page.nextCursor.publishedAt, id: page.nextCursor.id })).toString("base64url");
  return renderExplore({
    initialItems: page.items.map(discoveryCard), initialNextCursor: cursor, featuredCollection, collections,
    initialUserId: account?.uid ?? null,
  });
}

function renderExplore(props: React.ComponentProps<typeof ExploreClient>) {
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
      <ExploreClient {...props} />
    </main>
  );
}
