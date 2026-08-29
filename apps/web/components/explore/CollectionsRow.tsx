"use client";

export type CollectionSummary = {
  id:      string;
  slug:    string;
  title:   string;
  tagline: string | null;
};

export function CollectionsRow({ collections }: { collections: CollectionSummary[] }) {
  if (collections.length === 0) return null;

  return (
    <div style={{ marginBottom: 28 }}>
      {/* Label */}
      <p
        style={{
          fontFamily:    "var(--font-mono)",
          fontSize:      10,
          fontWeight:    600,
          color:         "#5C5648",
          letterSpacing: "0.1em",
          textTransform: "uppercase",
          marginBottom:  10,
        }}
      >
        Collections
      </p>

      {/* Horizontal scroll strip */}
      <div
        style={{
          display:        "flex",
          gap:            8,
          overflowX:      "auto",
          paddingBottom:  4,
          scrollbarWidth: "none",
        }}
      >
        {collections.map((c) => (
          <a
            key={c.id}
            href={`/collections/${c.slug}`}
            style={{
              flexShrink:    0,
              display:       "flex",
              flexDirection: "column",
              gap:           3,
              padding:       "10px 14px",
              borderRadius:  12,
              background:    "#1C1815",
              border:        "1px solid #332C25",
              textDecoration: "none",
              maxWidth:      200,
              transition:    "border-color 0.15s",
            }}
            onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.borderColor = "rgba(212,162,76,0.4)"; }}
            onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.borderColor = "#332C25"; }}
          >
            <span
              style={{
                fontFamily:   "var(--font-serif)",
                fontSize:     13,
                fontStyle:    "italic",
                color:        "#C4BBA9",
                whiteSpace:   "nowrap",
                overflow:     "hidden",
                textOverflow: "ellipsis",
              }}
            >
              {c.title}
            </span>
            {c.tagline && (
              <span
                style={{
                  fontFamily:   "var(--font-sans)",
                  fontSize:     10.5,
                  color:        "#5C5648",
                  whiteSpace:   "nowrap",
                  overflow:     "hidden",
                  textOverflow: "ellipsis",
                }}
              >
                {c.tagline}
              </span>
            )}
          </a>
        ))}
      </div>
    </div>
  );
}
