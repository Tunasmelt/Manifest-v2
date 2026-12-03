import { cache } from "react";
import { discoveryCard } from "@manifest/db/explore";
import { firebaseDb } from "@/lib/server/firebase";
import { getCollection } from "../../../../../../functions/src/discovery";
import { DbError } from "../../../../../../packages/db/src/errors";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DocumentCard } from "@/components/explore/DocumentCard";

type Props = { params: Promise<{ slug: string }> };

// ── Normalised shape ──────────────────────────────────────────────────────────

type Piece = {
  position:       number;
  editorial_note: string | null;
  document: {
    id:              string;
    title:           string;
    format:          "portrait" | "landscape" | "square";
    word_count:      number;
    page_count:      number;
    cover_image_url: string | null;
    created_at:      string;
  };
  author: {
    username:     string;
    display_name: string;
    avatar_url:   string | null;
  } | null;
};

const firebaseCollection = cache(async (slug: string) => {
  try {
    return await getCollection(firebaseDb(), slug);
  } catch (error) {
    if (error instanceof DbError && error.kind === "not-found") return null;
    throw error;
  }
});

// ── Metadata ──────────────────────────────────────────────────────────────────

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const data = await firebaseCollection(slug);

  if (!data) return { title: "Manifest" };

  const title       = data.title;
  const description = data.tagline ?? `A curated collection on Manifest.`;

  return {
    title:     `${title} · Manifest`,
    description,
    openGraph: { title, description, type: "website" },
    twitter:   { card: "summary", title, description },
  };
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default async function CollectionPage({ params }: Props) {
  const { slug } = await params;
  const collection = await firebaseCollection(slug);
  if (!collection) notFound();
  const pieces = collection.entries.map(({ document, position, note }) => {
    const card = discoveryCard(document);
    return { document: card, position, editorial_note: note ?? null, author: card.profiles };
  });
  return renderCollection(collection, pieces);
}

function renderCollection(collection: { title: string; tagline?: string | null }, pieces: Piece[]) {
  const pieceCount = pieces.length;

  // ── Render ──────────────────────────────────────────────────────────────────
  return (
    <main className="max-w-4xl mx-auto px-6 py-12" style={{ minHeight: "100vh" }}>

      {/* Back — Tailwind hover: so it works without JS hydration */}
      <a
        href="/explore"
        className="inline-block mb-8 text-[#5C5648] hover:text-[#8A8275] transition-colors duration-150"
        style={{ fontFamily: "var(--font-mono)", fontSize: 11, letterSpacing: "0.1em", textDecoration: "none" }}
      >
        ← Explore
      </a>

      {/* Collection header */}
      <div style={{ marginBottom: 48, paddingBottom: 32, borderBottom: "1px solid #1C1815" }}>
        <p
          style={{
            fontFamily:    "var(--font-mono)",
            fontSize:      10,
            letterSpacing: "0.18em",
            textTransform: "uppercase",
            color:         "#5C5648",
            marginBottom:  12,
          }}
        >
          Collection
        </p>

        <h1
          style={{
            fontFamily: "var(--font-display)",
            fontStyle:  "italic",
            fontSize:   36,
            fontWeight: 400,
            color:      "#F2EDE3",
            lineHeight: 1.15,
            margin:     "0 0 12px",
          }}
        >
          {collection.title}
        </h1>

        {collection.tagline && (
          <p
            style={{
              fontFamily: "var(--font-sans)",
              fontSize:   15,
              color:      "#8A8275",
              lineHeight: 1.6,
              maxWidth:   560,
              margin:     "0 0 16px",
            }}
          >
            {collection.tagline}
          </p>
        )}

        <span
          style={{
            fontFamily:    "var(--font-mono)",
            fontSize:      10.5,
            color:         "#5C5648",
            letterSpacing: "0.06em",
          }}
        >
          {pieceCount} {pieceCount === 1 ? "piece" : "pieces"}
        </span>
      </div>

      {/* Piece grid */}
      {pieces.length === 0 ? (
        <p
          style={{
            fontFamily: "var(--font-serif)",
            fontStyle:  "italic",
            fontSize:   16,
            color:      "#3A342C",
            textAlign:  "center",
            marginTop:  60,
          }}
        >
          No pieces in this collection yet.
        </p>
      ) : (
        <div
          style={{
            display:             "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))",
            gap:                 28,
          }}
        >
          {pieces.map((piece) => (
            <div key={piece.document.id}>
              {/* Editorial note above the card when present */}
              {piece.editorial_note && (
                <p
                  style={{
                    fontFamily:   "var(--font-serif)",
                    fontStyle:    "italic",
                    fontSize:     13,
                    color:        "#8A8275",
                    lineHeight:   1.55,
                    marginBottom: 10,
                    paddingLeft:  12,
                    borderLeft:   "2px solid #332C25",
                  }}
                >
                  {piece.editorial_note}
                </p>
              )}
              <DocumentCard document={piece.document} author={piece.author} />
            </div>
          ))}
        </div>
      )}
    </main>
  );
}
