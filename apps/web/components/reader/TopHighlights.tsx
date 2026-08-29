"use client";

type PaperTone = { bg: string; fg: string; rule: string };

type Props = {
  /** All selected_text values from ALL readers — used for frequency ranking. */
  allPassages: string[];
  tone:        PaperTone;
};

// ── TopHighlights ─────────────────────────────────────────────────────────────
// Shown after the final spread — lists the most-highlighted passages ranked by
// how many readers independently highlighted overlapping text.
// allPassages must include highlights from all users (not just the current user).

export function TopHighlights({ allPassages, tone }: Props) {
  if (allPassages.length === 0) return null;

  // Group by selected_text (normalised) and count
  const counts = new Map<string, { text: string; count: number }>();
  for (const text of allPassages) {
    const key = text.trim().toLowerCase();
    if (!key || key.length < 10) continue; // skip trivially short selections
    const existing = counts.get(key);
    if (existing) {
      existing.count++;
    } else {
      counts.set(key, { text: text.trim(), count: 1 });
    }
  }

  // Only show passages highlighted by 2+ people, sorted by count desc, top 5
  const top = [...counts.values()]
    .filter((v) => v.count >= 2)
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  if (top.length === 0) return null;

  return (
    <div
      style={{
        padding:    "52px 56px 40px",
        color:      tone.fg,
        borderTop:  `1px solid ${tone.rule}55`,
        marginTop:  20,
      }}
    >
      {/* Section header */}
      <div
        style={{
          display:       "flex",
          alignItems:    "center",
          gap:           10,
          marginBottom:  28,
        }}
      >
        <HighlightIcon color={tone.fg} />
        <span
          style={{
            fontFamily:    "var(--font-mono)",
            fontSize:      9.5,
            letterSpacing: "0.15em",
            textTransform: "uppercase",
            color:         tone.fg,
            opacity:       0.45,
          }}
        >
          Most Highlighted
        </span>
      </div>

      {/* Passages */}
      <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
        {top.map(({ text, count }, i) => (
          <div
            key={i}
            style={{
              padding:    "12px 16px",
              borderLeft: `2px solid ${tone.rule}`,
              background: `${tone.rule}18`,
              borderRadius: "0 6px 6px 0",
            }}
          >
            <p
              style={{
                fontFamily:  "var(--font-serif)",
                fontStyle:   "italic",
                fontSize:    14,
                lineHeight:  1.6,
                color:       tone.fg,
                margin:      "0 0 6px",
                // truncate long passages
                overflow:    "hidden",
                display:     "-webkit-box",
                WebkitLineClamp: 3,
                WebkitBoxOrient: "vertical",
              }}
            >
              &ldquo;{text}&rdquo;
            </p>
            <span
              style={{
                fontFamily:    "var(--font-mono)",
                fontSize:      9.5,
                letterSpacing: "0.08em",
                opacity:       0.45,
                color:         tone.fg,
              }}
            >
              {count} reader{count === 1 ? "" : "s"} highlighted this
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function HighlightIcon({ color }: { color: string }) {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none">
      <path
        d="M15.232 5.232l3.536 3.536M9 11l6-6 4 4-6 6H9v-4z"
        stroke={color}
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity="0.45"
      />
    </svg>
  );
}
