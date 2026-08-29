"use client";

export type FeaturedCollection = {
  id:      string;
  title:   string;
  tagline: string | null;
  firstPiece: {
    document_id: string;
    editorial_note: string | null;
    documents: {
      id:    string;
      title: string;
      profiles: { username: string; display_name: string } | null;
    } | null;
  } | null;
};

export function EditorLetterCard({ collection }: { collection: FeaturedCollection }) {
  const piece    = collection.firstPiece;
  const doc      = piece?.documents ?? null;
  const author   = doc?.profiles ?? null;
  const href     = doc ? `/read/${doc.id}` : null;

  return (
    <div
      style={{
        position:     "relative",
        borderRadius: 18,
        overflow:     "hidden",
        border:       "1px solid rgba(212,162,76,0.25)",
        marginBottom: 32,
      }}
    >
      {/* Oxblood base */}
      <div style={{ background: "#7A2E26", padding: "28px 28px 24px" }}>
        {/* Bottom darkening overlay */}
        <div
          style={{
            position:        "absolute",
            bottom:          0,
            left:            0,
            right:           0,
            height:          100,
            background:      "linear-gradient(to top, rgba(20,17,15,0.7), transparent)",
            pointerEvents:   "none",
          }}
        />

        {/* Kicker */}
        <p
          style={{
            fontFamily:    "var(--font-mono)",
            fontSize:      10,
            fontWeight:    600,
            color:         "#D4A24C",
            letterSpacing: "0.14em",
            textTransform: "uppercase",
            marginBottom:  14,
          }}
        >
          Editor&apos;s Letter
        </p>

        {/* Collection title */}
        <h2
          style={{
            fontFamily:   "var(--font-display)",
            fontSize:     26,
            fontWeight:   400,
            fontStyle:    "italic",
            color:        "#F5EDD8",
            lineHeight:   1.25,
            marginBottom: collection.tagline ? 10 : 18,
          }}
        >
          {collection.title}
        </h2>

        {/* Tagline */}
        {collection.tagline && (
          <p
            style={{
              fontFamily:   "var(--font-serif)",
              fontSize:     14,
              color:        "rgba(245,237,216,0.6)",
              lineHeight:   1.6,
              marginBottom: 18,
            }}
          >
            {collection.tagline}
          </p>
        )}

        {/* Featured piece + CTA */}
        {doc && href && (
          <div
            style={{
              display:      "flex",
              alignItems:   "center",
              justifyContent: "space-between",
              gap:          16,
              paddingTop:   16,
              borderTop:    "1px solid rgba(245,237,216,0.12)",
            }}
          >
            <div style={{ minWidth: 0 }}>
              {piece?.editorial_note && (
                <p
                  style={{
                    fontFamily:    "var(--font-mono)",
                    fontSize:      9.5,
                    color:         "#8A7A6A",
                    letterSpacing: "0.08em",
                    textTransform: "uppercase",
                    marginBottom:  4,
                  }}
                >
                  Featured piece
                </p>
              )}
              <p
                style={{
                  fontFamily:   "var(--font-serif)",
                  fontSize:     15,
                  fontStyle:    "italic",
                  color:        "#F5EDD8",
                  whiteSpace:   "nowrap",
                  overflow:     "hidden",
                  textOverflow: "ellipsis",
                }}
              >
                {doc.title}
              </p>
              {author && (
                <p
                  style={{
                    fontFamily:    "var(--font-mono)",
                    fontSize:      10,
                    color:         "rgba(245,237,216,0.45)",
                    letterSpacing: "0.04em",
                    marginTop:     3,
                  }}
                >
                  {author.display_name || author.username}
                </p>
              )}
            </div>

            <a
              href={href}
              style={{
                flexShrink:    0,
                padding:       "9px 20px",
                borderRadius:  10,
                background:    "#D4A24C",
                color:         "#14110F",
                fontFamily:    "var(--font-mono)",
                fontSize:      11,
                fontWeight:    700,
                letterSpacing: "0.06em",
                textDecoration: "none",
                whiteSpace:    "nowrap",
                transition:    "background 0.15s",
              }}
              onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.background = "#C4923C"; }}
              onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.background = "#D4A24C"; }}
            >
              Read →
            </a>
          </div>
        )}
      </div>
    </div>
  );
}
