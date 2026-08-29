"use client";

import { useState } from "react";

// ── Types ──────────────────────────────────────────────────────────────────────

export type EngagementDoc = {
  id:           string;
  title:        string;
  format:       string | null;
  content_state: string;
  page_count:   number | null;
  word_count:   number | null;
  highlights:   number;
  comments:     number;
  votes:        number;
  bookmarks:    number;
};

type SortKey = "title" | "highlights" | "comments" | "votes" | "bookmarks" | "total";

type Props = {
  documents: EngagementDoc[];
};

// ── EngagementTable ────────────────────────────────────────────────────────────

export function EngagementTable({ documents }: Props) {
  const [sortKey, setSortKey] = useState<SortKey>("total");
  const [asc, setAsc]         = useState(false);

  function handleSort(key: SortKey) {
    if (key === sortKey) {
      setAsc((a) => !a);
    } else {
      setSortKey(key);
      setAsc(key === "title");
    }
  }

  const sorted = [...documents].sort((a, b) => {
    let va: number | string;
    let vb: number | string;
    if (sortKey === "title") {
      va = a.title.toLowerCase();
      vb = b.title.toLowerCase();
    } else if (sortKey === "total") {
      va = a.highlights + a.comments + a.votes + a.bookmarks;
      vb = b.highlights + b.comments + b.votes + b.bookmarks;
    } else {
      va = a[sortKey] as number;
      vb = b[sortKey] as number;
    }
    if (va < vb) return asc ? -1 : 1;
    if (va > vb) return asc ? 1 : -1;
    return 0;
  });

  if (documents.length === 0) {
    return (
      <p style={{ fontFamily: "var(--font-serif)", fontStyle: "italic", fontSize: 14, color: "#3A342C", padding: "24px 0" }}>
        No documents yet — create one to start tracking engagement.
      </p>
    );
  }

  const hasAnyEngagement = documents.some(
    (d) => d.highlights + d.comments + d.votes + d.bookmarks > 0
  );

  return (
    <div style={{ overflowX: "auto" }}>
      {!hasAnyEngagement && (
        <p style={{ fontFamily: "var(--font-serif)", fontStyle: "italic", fontSize: 13, color: "#3A342C", margin: "0 0 16px" }}>
          No reader activity yet — share your published documents to start seeing engagement.
        </p>
      )}
      <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 560 }}>
        <thead>
          <tr style={{ borderBottom: "1px solid #332C25" }}>
            <Th label="Document" sortKey="title"    current={sortKey} asc={asc} onSort={handleSort} left />
            <Th label="★"        sortKey="bookmarks" current={sortKey} asc={asc} onSort={handleSort} title="Bookmarks" />
            <Th label="✦"        sortKey="highlights" current={sortKey} asc={asc} onSort={handleSort} title="Highlights" />
            <Th label="✉"        sortKey="comments"  current={sortKey} asc={asc} onSort={handleSort} title="Comments" />
            <Th label="◉"        sortKey="votes"     current={sortKey} asc={asc} onSort={handleSort} title="Poll votes" />
            <Th label="Σ"        sortKey="total"     current={sortKey} asc={asc} onSort={handleSort} title="Total engagement" />
          </tr>
        </thead>
        <tbody>
          {sorted.map((doc) => {
            const total = doc.highlights + doc.comments + doc.votes + doc.bookmarks;
            return (
              <tr
                key={doc.id}
                style={{ borderBottom: "1px solid #1C1815" }}
                onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.background = "#1A1713"; }}
                onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.background = "transparent"; }}
              >
                {/* Title + state badge */}
                <td style={{ padding: "10px 12px 10px 0" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <StateBadge state={doc.content_state} />
                    <a
                      href={doc.content_state === "public" ? `/read/${doc.id}` : `/write/${doc.id}`}
                      style={{
                        fontFamily:   "var(--font-sans)",
                        fontSize:     13,
                        color:        "#C4BBA9",
                        textDecoration: "none",
                        overflow:     "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace:   "nowrap",
                        maxWidth:     240,
                        display:      "block",
                      }}
                      onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.color = "#F2EDE3"; }}
                      onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.color = "#C4BBA9"; }}
                    >
                      {doc.title || "Untitled"}
                    </a>
                  </div>
                  {(doc.page_count ?? 0) > 0 && (
                    <span style={{ fontFamily: "var(--font-mono)", fontSize: 10, color: "#3A342C", marginLeft: 24 }}>
                      {doc.page_count} p · {doc.word_count ? `${(doc.word_count / 1000).toFixed(1)}k w` : ""}
                    </span>
                  )}
                </td>
                <NumCell val={doc.bookmarks}  />
                <NumCell val={doc.highlights} />
                <NumCell val={doc.comments}   />
                <NumCell val={doc.votes}      />
                <NumCell val={total} bold />
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// ── Sub-components ─────────────────────────────────────────────────────────────

function Th({
  label, sortKey, current, asc, onSort, left, title,
}: {
  label:    string;
  sortKey:  SortKey;
  current:  SortKey;
  asc:      boolean;
  onSort:   (k: SortKey) => void;
  left?:    boolean;
  title?:   string;
}) {
  const active = sortKey === current;
  return (
    <th
      title={title}
      onClick={() => onSort(sortKey)}
      style={{
        padding:       "8px 12px 8px " + (left ? "0" : "12px"),
        textAlign:     left ? "left" : "right",
        fontFamily:    "var(--font-mono)",
        fontSize:      9.5,
        letterSpacing: "0.1em",
        color:         active ? "#D4A24C" : "#5C5648",
        cursor:        "pointer",
        userSelect:    "none",
        whiteSpace:    "nowrap",
      }}
    >
      {label} {active ? (asc ? "↑" : "↓") : ""}
    </th>
  );
}

function NumCell({ val, bold }: { val: number; bold?: boolean }) {
  return (
    <td
      style={{
        padding:    "10px 12px",
        textAlign:  "right",
        fontFamily: "var(--font-mono)",
        fontSize:   12,
        color:      val > 0 ? (bold ? "#D4A24C" : "#C4BBA9") : "#2A2520",
        fontWeight: bold ? 600 : 400,
      }}
    >
      {val > 0 ? val : "—"}
    </td>
  );
}

function StateBadge({ state }: { state: string }) {
  const colors = {
    public:  { bg: "#1A2E1A", fg: "#7A9472", label: "pub" },
    draft:   { bg: "#2A2520", fg: "#8A7055", label: "dft" },
    private: { bg: "#1C1815", fg: "#3A342C", label: "prv" },
  } as const;
  const cfg = colors[state as keyof typeof colors] ?? colors.private;
  return (
    <span
      style={{
        fontFamily:    "var(--font-mono)",
        fontSize:      8,
        letterSpacing: "0.08em",
        padding:       "1px 4px",
        borderRadius:  3,
        background:    cfg.bg,
        color:         cfg.fg,
        flexShrink:    0,
        textTransform: "uppercase",
      }}
    >
      {cfg.label}
    </span>
  );
}
