"use client";

import { useState } from "react";

type Chapter = {
  documentId:    string;
  chapterTitle:  string | null;
  docTitle:      string;
  position:      number;
};

type Props = {
  anthologyId:   string;
  anthologyTitle: string;
  currentDocId:  string;
  chapters:      Chapter[];
};

export function AnthologyChapterNav({
  anthologyId,
  anthologyTitle,
  currentDocId,
  chapters,
}: Props) {
  const [open, setOpen] = useState(false);

  const currentIdx = chapters.findIndex((c) => c.documentId === currentDocId);
  // Guard: document might have been removed from anthology after URL was created
  const notInAnthology = currentIdx === -1;
  const prev    = !notInAnthology && currentIdx > 0 ? chapters[currentIdx - 1] : null;
  const next    = !notInAnthology && currentIdx < chapters.length - 1 ? chapters[currentIdx + 1] : null;
  const current = chapters[currentIdx] ?? null;

  function chapterHref(docId: string) {
    return `/read/${docId}?anthology=${anthologyId}`;
  }

  return (
    <>
      {/* ── Spacer so reader content isn't hidden behind the nav ────────── */}
      <div style={{ height: "calc(52px + env(safe-area-inset-bottom, 0px))" }} />

      {/* ── Fixed bottom nav bar ─────────────────────────────────────────── */}
      <div
        style={{
          position:          "fixed",
          bottom:            0,
          left:              0,
          right:             0,
          zIndex:            100,
          background:        "rgba(20,17,15,0.92)",
          backdropFilter:    "blur(12px)",
          WebkitBackdropFilter: "blur(12px)",
          borderTop:         "1px solid rgba(92,86,72,0.25)",
          display:           "flex",
          alignItems:        "center",
          padding:           "0 24px env(safe-area-inset-bottom, 0px)",
          height:            "calc(52px + env(safe-area-inset-bottom, 0px))",
          gap:               12,
        }}
      >
        {/* Prev */}
        {prev ? (
          <a
            href={chapterHref(prev.documentId)}
            style={{
              display:       "flex",
              alignItems:    "center",
              gap:           6,
              color:         "#8A8275",
              fontSize:      12,
              fontFamily:    "var(--font-mono)",
              textDecoration: "none",
              flexShrink:    0,
              maxWidth:      "26%",
              overflow:      "hidden",
              textOverflow:  "ellipsis",
              whiteSpace:    "nowrap",
            }}
            title={prev.chapterTitle ?? prev.docTitle}
          >
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none" style={{ flexShrink: 0 }}>
              <path d="M9 3L5 7l4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
            <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {prev.chapterTitle ?? prev.docTitle}
            </span>
          </a>
        ) : (
          <div style={{ flex: "none", minWidth: 0 }} />
        )}

        {/* Centre: anthology title + chapter indicator */}
        <div
          style={{
            flex:       1,
            textAlign:  "center",
            minWidth:   0,
          }}
        >
          <button
            onClick={() => setOpen((o) => !o)}
            style={{
              background:  "none",
              border:      "none",
              cursor:      "pointer",
              padding:     "4px 8px",
              borderRadius: 4,
              display:     "inline-flex",
              flexDirection: "column",
              alignItems:  "center",
              gap:         1,
            }}
          >
            <span
              style={{
                fontSize:      10,
                fontFamily:    "var(--font-mono)",
                color:         "#5C5648",
                letterSpacing: "0.1em",
                textTransform: "uppercase",
                overflow:      "hidden",
                textOverflow:  "ellipsis",
                whiteSpace:    "nowrap",
                maxWidth:      200,
              }}
            >
              {anthologyTitle}
            </span>
            <span
              style={{
                fontSize:      12,
                fontFamily:    "var(--font-serif)",
                color:         "#C4BBA9",
                overflow:      "hidden",
                textOverflow:  "ellipsis",
                whiteSpace:    "nowrap",
                maxWidth:      220,
              }}
            >
              {notInAnthology ? "Not in anthology" : `${currentIdx + 1} / ${chapters.length}`}
              {!notInAnthology && current && (
                <>
                  {" · "}
                  {current.chapterTitle ?? current.docTitle}
                </>
              )}
            </span>
          </button>
        </div>

        {/* Next */}
        {next ? (
          <a
            href={chapterHref(next.documentId)}
            style={{
              display:       "flex",
              alignItems:    "center",
              gap:           6,
              color:         "#8A8275",
              fontSize:      12,
              fontFamily:    "var(--font-mono)",
              textDecoration: "none",
              flexShrink:    0,
              maxWidth:      "26%",
              overflow:      "hidden",
              textOverflow:  "ellipsis",
              whiteSpace:    "nowrap",
            }}
            title={next.chapterTitle ?? next.docTitle}
          >
            <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {next.chapterTitle ?? next.docTitle}
            </span>
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none" style={{ flexShrink: 0 }}>
              <path d="M5 3l4 4-4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
          </a>
        ) : (
          <div style={{ flex: "none", minWidth: 0 }} />
        )}
      </div>

      {/* ── Chapter list drawer ───────────────────────────────────────────── */}
      {open && (
        <>
          {/* Backdrop */}
          <div
            style={{
              position: "fixed",
              inset:    0,
              zIndex:   99,
              background: "rgba(0,0,0,0.5)",
            }}
            onClick={() => setOpen(false)}
          />
          {/* Panel */}
          <div
            style={{
              position:  "fixed",
              bottom:    52,
              left:      "50%",
              transform: "translateX(-50%)",
              width:     "min(480px, 92vw)",
              maxHeight: "60vh",
              zIndex:    100,
              background: "#1A1612",
              border:    "1px solid rgba(92,86,72,0.25)",
              borderRadius: "8px 8px 0 0",
              overflowY: "auto",
            }}
          >
            {/* Panel header */}
            <div
              style={{
                padding:      "16px 20px 12px",
                borderBottom: "1px solid rgba(92,86,72,0.2)",
                display:      "flex",
                alignItems:   "baseline",
                justifyContent: "space-between",
              }}
            >
              <span
                style={{
                  fontFamily:    "var(--font-serif)",
                  fontSize:      15,
                  color:         "#C4BBA9",
                  fontWeight:    600,
                }}
              >
                {anthologyTitle}
              </span>
              <a
                href={`/anthologies/${anthologyId}`}
                style={{
                  fontSize:      11,
                  fontFamily:    "var(--font-mono)",
                  color:         "#5C5648",
                  textDecoration: "none",
                  letterSpacing: "0.04em",
                }}
              >
                View anthology →
              </a>
            </div>

            {/* Chapter list */}
            <ol style={{ listStyle: "none", margin: 0, padding: "8px 0" }}>
              {chapters.map((ch, idx) => {
                const isCurrent = ch.documentId === currentDocId;
                return (
                  <li key={ch.documentId}>
                    <a
                      href={chapterHref(ch.documentId)}
                      onClick={() => setOpen(false)}
                      style={{
                        display:        "flex",
                        alignItems:     "baseline",
                        gap:            12,
                        padding:        "10px 20px",
                        textDecoration: "none",
                        background:     isCurrent ? "rgba(212,162,76,0.06)" : "transparent",
                        borderLeft:     isCurrent ? "2px solid #D4A24C" : "2px solid transparent",
                        transition:     "background 0.1s",
                      }}
                    >
                      <span
                        style={{
                          fontSize:      10,
                          fontFamily:    "var(--font-mono)",
                          color:         isCurrent ? "#D4A24C" : "#5C5648",
                          letterSpacing: "0.1em",
                          minWidth:      20,
                          flexShrink:    0,
                        }}
                      >
                        {String(idx + 1).padStart(2, "0")}
                      </span>
                      <span
                        style={{
                          fontSize:   14,
                          fontFamily: "var(--font-serif)",
                          color:      isCurrent ? "#D4A24C" : "#8A8275",
                          flex:       1,
                          lineHeight: 1.4,
                        }}
                      >
                        {ch.chapterTitle ?? ch.docTitle}
                      </span>
                      {isCurrent && (
                        <span style={{ fontSize: 10, color: "#D4A24C", fontFamily: "var(--font-mono)" }}>
                          reading
                        </span>
                      )}
                    </a>
                  </li>
                );
              })}
            </ol>
          </div>
        </>
      )}
    </>
  );
}
