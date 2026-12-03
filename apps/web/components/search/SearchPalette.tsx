"use client";

import { useState, useEffect, useRef, useCallback } from "react";

// ── Types ──────────────────────────────────────────────────────────────────────

type SearchResult = {
  id:              string;
  title:           string;
  format:          "portrait" | "landscape" | "square";
  word_count:      number;
  cover_image_url: string | null;
  profiles: {
    username:     string;
    display_name: string;
    avatar_url:   string | null;
  } | null;
};

type ApiResponse = { items: SearchResult[]; nextCursor: string | null };

const FORMAT_LABEL: Record<string, string> = {
  portrait:  "Essay",
  landscape: "Spread",
  square:    "Note",
};

const RECENT_KEY = "manifest_recent_searches";
const MAX_RECENT = 6;

function etr(words: number): string {
  return `${Math.max(1, Math.round(words / 200))} min`;
}

function loadRecent(): string[] | null {
  try {
    const recent: unknown = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "null");
    return Array.isArray(recent) && recent.every(item => typeof item === "string") ? recent : null;
  } catch { return null; }
}

function saveRecent(q: string) {
  const prev = (loadRecent() ?? []).filter((s) => s !== q);
  localStorage.setItem(RECENT_KEY, JSON.stringify([q, ...prev].slice(0, MAX_RECENT)));
}

// ── Component ──────────────────────────────────────────────────────────────────

type Props = { open: boolean; onClose: () => void };

export function SearchPalette({ open, onClose }: Props) {
  const [query,   setQuery]   = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [cursor,  setCursor]  = useState(0); // keyboard selected index
  const [recent,  setRecent]  = useState<string[]>([]);

  const inputRef  = useRef<HTMLInputElement>(null);
  const abortRef  = useRef<AbortController | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Load recent on open
  useEffect(() => {
    if (open) {
      setRecent(loadRecent() ?? []);
      setQuery("");
      setResults([]);
      setCursor(0);
      setTimeout(() => inputRef.current?.focus(), 10);
    }
  }, [open]);

  // Fetch results
  const search = useCallback((q: string) => {
    if (abortRef.current) abortRef.current.abort();
    if (!q.trim()) { setResults([]); setLoading(false); return; }

    abortRef.current = new AbortController();
    setLoading(true);

    fetch(`/api/explore/search?q=${encodeURIComponent(q)}&limit=8`, {
      signal: abortRef.current.signal,
    })
      .then((r) => r.json())
      .then((data: ApiResponse) => {
        setResults(data.items ?? []);
        setCursor(0);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => search(query), 280);
    return () => { if (debounceRef.current) clearTimeout(debounceRef.current); };
  }, [query, search]);

  // Keyboard nav
  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      const list = results;
      if (e.key === "ArrowDown")  { e.preventDefault(); setCursor((c) => Math.min(c + 1, list.length - 1)); }
      if (e.key === "ArrowUp")    { e.preventDefault(); setCursor((c) => Math.max(c - 1, 0)); }
      if (e.key === "Escape")     { onClose(); }
      if (e.key === "Enter" && list[cursor]) {
        const item = list[cursor]!;
        saveRecent(item.title);
        window.location.href = `/read/${item.id}`;
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, results, cursor, onClose]);

  if (!open) return null;

  const showRecent = !query.trim() && recent.length > 0;

  return (
    <>
      {/* Backdrop */}
      <div
        onClick={onClose}
        style={{
          position: "fixed", inset: 0, zIndex: 200,
          background: "rgba(13,11,9,0.75)",
          backdropFilter: "blur(6px)",
        }}
      />

      {/* Palette */}
      <div
        style={{
          position:     "fixed",
          top:          "18vh",
          left:         "50%",
          transform:    "translateX(-50%)",
          zIndex:       201,
          width:        "min(640px, calc(100vw - 32px))",
          background:   "#1C1815",
          border:       "1px solid #332C25",
          borderRadius: 14,
          boxShadow:    "0 32px 80px rgba(0,0,0,0.7)",
          overflow:     "hidden",
        }}
      >
        {/* Input row */}
        <div
          style={{
            display:      "flex",
            alignItems:   "center",
            gap:          10,
            padding:      "12px 16px",
            borderBottom: "1px solid #262220",
          }}
        >
          <SearchIcon />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search Manifest…"
            style={{
              flex:        1,
              background:  "transparent",
              border:      "none",
              outline:     "none",
              fontFamily:  "var(--font-sans)",
              fontSize:    16,
              color:       "#F2EDE3",
            }}
          />
          {loading && <LoadingDots />}
          <kbd
            style={{
              fontFamily:    "var(--font-mono)",
              fontSize:      10,
              color:         "#5C5648",
              background:    "#141110",
              border:        "1px solid #332C25",
              borderRadius:  4,
              padding:       "2px 6px",
            }}
          >
            ESC
          </kbd>
        </div>

        {/* Results */}
        <div style={{ maxHeight: "60vh", overflowY: "auto" }}>
          {showRecent && (
            <div style={{ padding: "8px 0 4px" }}>
              <p
                style={{
                  fontFamily:    "var(--font-mono)",
                  fontSize:      9,
                  letterSpacing: "0.14em",
                  textTransform: "uppercase",
                  color:         "#5C5648",
                  padding:       "4px 16px 8px",
                }}
              >
                Recent
              </p>
              {recent.map((s, i) => (
                <button
                  key={i}
                  onClick={() => setQuery(s)}
                  style={{
                    display:   "flex",
                    alignItems: "center",
                    gap:       10,
                    width:     "100%",
                    padding:   "8px 16px",
                    background: "transparent",
                    border:    "none",
                    cursor:    "pointer",
                    textAlign: "left",
                    color:     "#8A8275",
                    fontFamily: "var(--font-sans)",
                    fontSize:  14,
                  }}
                  onMouseEnter={(e) => ((e.currentTarget as HTMLElement).style.background = "#26211C")}
                  onMouseLeave={(e) => ((e.currentTarget as HTMLElement).style.background = "transparent")}
                >
                  <ClockIcon />
                  {s}
                </button>
              ))}
            </div>
          )}

          {results.length > 0 && (
            <div style={{ padding: "4px 0 8px" }}>
              {!showRecent && query && (
                <p
                  style={{
                    fontFamily:    "var(--font-mono)",
                    fontSize:      9,
                    letterSpacing: "0.14em",
                    textTransform: "uppercase",
                    color:         "#5C5648",
                    padding:       "4px 16px 8px",
                  }}
                >
                  Results
                </p>
              )}
              {results.map((item, i) => {
                const isActive = i === cursor;
                const author   = item.profiles?.display_name ?? item.profiles?.username ?? "Unknown";
                return (
                  <a
                    key={item.id}
                    href={`/read/${item.id}`}
                    onClick={() => { saveRecent(item.title); onClose(); }}
                    onMouseEnter={() => setCursor(i)}
                    style={{
                      display:        "flex",
                      alignItems:     "center",
                      gap:            12,
                      padding:        "10px 16px",
                      background:     isActive ? "#26211C" : "transparent",
                      textDecoration: "none",
                      transition:     "background 0.1s",
                    }}
                  >
                    {/* Format chip */}
                    <span
                      style={{
                        fontFamily:    "var(--font-mono)",
                        fontSize:      8.5,
                        letterSpacing: "0.1em",
                        textTransform: "uppercase",
                        padding:       "2px 6px",
                        borderRadius:  3,
                        background:    "#262220",
                        color:         "#8A8275",
                        flexShrink:    0,
                        whiteSpace:    "nowrap",
                      }}
                    >
                      {FORMAT_LABEL[item.format] ?? item.format}
                    </span>

                    {/* Title + author */}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <p
                        style={{
                          fontFamily:   "var(--font-serif)",
                          fontSize:     14,
                          color:        "#F2EDE3",
                          margin:       0,
                          overflow:     "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace:   "nowrap",
                        }}
                      >
                        {item.title}
                      </p>
                      <p
                        style={{
                          fontFamily: "var(--font-sans)",
                          fontSize:   11,
                          color:      "#5C5648",
                          margin:     "2px 0 0",
                        }}
                      >
                        {author}
                      </p>
                    </div>

                    {/* ETR */}
                    <span
                      style={{
                        fontFamily:    "var(--font-mono)",
                        fontSize:      9.5,
                        color:         "#5C5648",
                        flexShrink:    0,
                      }}
                    >
                      {etr(item.word_count ?? 0)}
                    </span>
                  </a>
                );
              })}
            </div>
          )}

          {!loading && query.trim() && results.length === 0 && (
            <div style={{ padding: "32px 16px", textAlign: "center" }}>
              <p
                style={{
                  fontFamily: "var(--font-serif)",
                  fontStyle:  "italic",
                  fontSize:   14,
                  color:      "#5C5648",
                }}
              >
                No results for &quot;{query}&quot;
              </p>
            </div>
          )}

          {!query.trim() && !recent.length && (
            <div style={{ padding: "32px 16px", textAlign: "center" }}>
              <p
                style={{
                  fontFamily: "var(--font-mono)",
                  fontSize:   10,
                  letterSpacing: "0.1em",
                  color:      "#3D352C",
                  textTransform: "uppercase",
                }}
              >
                Type to search public documents
              </p>
            </div>
          )}
        </div>

        {/* Footer hint */}
        <div
          style={{
            display:      "flex",
            alignItems:   "center",
            gap:          14,
            padding:      "8px 16px",
            borderTop:    "1px solid #1C1815",
          }}
        >
          {[["↑↓", "navigate"], ["↵", "open"], ["esc", "close"]].map(([key, label]) => (
            <span key={key} style={{ display: "flex", alignItems: "center", gap: 5 }}>
              <kbd
                style={{
                  fontFamily: "var(--font-mono)",
                  fontSize:   9,
                  color:      "#5C5648",
                  background: "#141110",
                  border:     "1px solid #262220",
                  borderRadius: 3,
                  padding:    "1px 5px",
                }}
              >
                {key}
              </kbd>
              <span style={{ fontFamily: "var(--font-mono)", fontSize: 9, color: "#3D352C", letterSpacing: "0.08em" }}>
                {label}
              </span>
            </span>
          ))}
        </div>
      </div>
    </>
  );
}

// ── Icons ──────────────────────────────────────────────────────────────────────

function SearchIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" style={{ flexShrink: 0, color: "#5C5648" }}>
      <circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="1.5" />
      <path d="m16.5 16.5 3.5 3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function ClockIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" style={{ flexShrink: 0 }}>
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.5" />
      <path d="M12 7v5l3 2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function LoadingDots() {
  return (
    <div style={{ display: "flex", gap: 3, alignItems: "center" }}>
      {[0, 1, 2].map((i) => (
        <div
          key={i}
          style={{
            width:     4,
            height:    4,
            borderRadius: "50%",
            background: "#5C5648",
            animation: `pulse 1.4s ease-in-out ${i * 0.2}s infinite`,
          }}
        />
      ))}
    </div>
  );
}
