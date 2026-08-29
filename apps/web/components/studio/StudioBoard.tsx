"use client";

import { useState, useCallback, useRef, useEffect } from "react";

// ── Types ──────────────────────────────────────────────────────────────────────

export type StudioDoc = {
  id:                   string;
  title:                string;
  format:               "portrait" | "landscape" | "square";
  word_count:           number;
  content_state:        "private" | "draft" | "public";
  scheduled_publish_at: string | null;
  draft_token:          string | null;
  updated_at:           string;
  highlights:           number;
  bookmarks:            number;
};

// UI columns (4 lanes)
type Lane = "private" | "draft" | "scheduled" | "public";

function getLane(doc: StudioDoc): Lane {
  if (doc.content_state === "public")  return "public";
  if (doc.content_state === "private") return "private";
  // draft
  return doc.scheduled_publish_at ? "scheduled" : "draft";
}

// ── Helpers ────────────────────────────────────────────────────────────────────

const FORMAT_LABEL: Record<string, string> = {
  portrait:  "Essay",
  landscape: "Spread",
  square:    "Note",
};

const FORMAT_COLOR: Record<string, string> = {
  portrait:  "#2A3622",
  landscape: "#22303A",
  square:    "#3A2C1E",
};

const FORMAT_FG: Record<string, string> = {
  portrait:  "#7A9472",
  landscape: "#6A9AAA",
  square:    "#B08A5A",
};

function relTime(iso: string): string {
  const ms = Date.now() - new Date(iso).getTime();
  const m  = Math.floor(ms / 60_000);
  if (m < 1)   return "just now";
  if (m < 60)  return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24)  return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d < 30)  return `${d}d ago`;
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function countdown(iso: string): string {
  const ms = new Date(iso).getTime() - Date.now();
  if (ms <= 0) return "publishing soon";
  const d = Math.floor(ms / 86_400_000);
  const h = Math.floor((ms % 86_400_000) / 3_600_000);
  if (d > 0) return `${d}d ${h}h`;
  const m = Math.floor((ms % 3_600_000) / 60_000);
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

function formatWords(n: number): string {
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k w`;
  return `${n} w`;
}

// ── Lane config ────────────────────────────────────────────────────────────────

const LANE_CONFIG: Record<Lane, { label: string; accent: string; dim: string; bg: string }> = {
  private:   { label: "Private",   accent: "#8A8275", dim: "#3A342C", bg: "#161310" },
  draft:     { label: "Draft",     accent: "#7A9472", dim: "#2A3022", bg: "#121510" },
  scheduled: { label: "Scheduled", accent: "#D4A24C", dim: "#3A2E14", bg: "#161210" },
  public:    { label: "Public",    accent: "#E08263", dim: "#3A221A", bg: "#161110" },
};

const LANE_ORDER: Lane[] = ["private", "draft", "scheduled", "public"];

// ── StudioBoard ────────────────────────────────────────────────────────────────

export function StudioBoard({ docs: initialDocs }: { docs: StudioDoc[] }) {
  const [docs, setDocs]       = useState<StudioDoc[]>(initialDocs);
  const [view, setView]       = useState<"kanban" | "calendar">("kanban");
  const [dragging, setDragging] = useState<string | null>(null);
  const [overLane, setOverLane] = useState<Lane | null>(null);
  const [pending, setPending]   = useState<Set<string>>(new Set());
  const dragDocId = useRef<string | null>(null);

  // ── DnD handlers ────────────────────────────────────────────────────────────

  const handleDragStart = useCallback((docId: string) => {
    dragDocId.current = docId;
    setDragging(docId);
  }, []);

  const handleDragEnd = useCallback(() => {
    dragDocId.current = null;
    setDragging(null);
    setOverLane(null);
  }, []);

  const handleSchedule = useCallback(async (docId: string, scheduledAt: string | null) => {
    const doc = docs.find((d) => d.id === docId);
    if (!doc) return;

    // Optimistic update — move into scheduled lane (still content_state: "draft")
    setDocs((prev) =>
      prev.map((d) =>
        d.id === docId
          ? { ...d, scheduled_publish_at: scheduledAt }
          : d
      )
    );
    setPending((s) => new Set(s).add(docId));

    try {
      const res = await fetch(`/api/documents/${docId}/state`, {
        method:  "PATCH",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify({
          content_state:        "draft",
          scheduled_publish_at: scheduledAt,
        }),
      });
      if (!res.ok) throw new Error("Failed");
    } catch {
      // Rollback
      setDocs((prev) =>
        prev.map((d) =>
          d.id === docId ? { ...d, scheduled_publish_at: doc.scheduled_publish_at } : d
        )
      );
    } finally {
      setPending((s) => { const n = new Set(s); n.delete(docId); return n; });
    }
  }, [docs]);

  const handleDrop = useCallback(async (targetLane: Lane) => {
    const docId = dragDocId.current;
    if (!docId) return;

    const doc = docs.find((d) => d.id === docId);
    if (!doc) return;

    const currentLane = getLane(doc);
    if (currentLane === targetLane) return;

    // Can't drag INTO scheduled — that requires a date picker
    if (targetLane === "scheduled") return;

    // Map lane → DB content_state
    const newState: "private" | "draft" | "public" =
      targetLane === "draft" ? "draft" :
      targetLane === "public" ? "public" : "private";

    // Optimistic update
    setDocs((prev) =>
      prev.map((d) =>
        d.id === docId
          ? { ...d, content_state: newState, scheduled_publish_at: null }
          : d
      )
    );
    setPending((s) => new Set(s).add(docId));

    try {
      const res = await fetch(`/api/documents/${docId}/state`, {
        method:  "PATCH",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify({ content_state: newState, scheduled_publish_at: null }),
      });

      if (!res.ok) throw new Error("Failed");

      // If transitioning to draft and we got a draft_token back, update it
      if (newState === "draft") {
        const json = await res.json() as { ok: boolean; draft_token?: string };
        if (json.draft_token) {
          setDocs((prev) =>
            prev.map((d) =>
              d.id === docId ? { ...d, draft_token: json.draft_token ?? d.draft_token } : d
            )
          );
        }
      }
    } catch {
      // Rollback
      setDocs((prev) =>
        prev.map((d) =>
          d.id === docId
            ? {
                ...d,
                content_state:        doc.content_state,
                scheduled_publish_at: doc.scheduled_publish_at,
              }
            : d
        )
      );
    } finally {
      setPending((s) => { const n = new Set(s); n.delete(docId); return n; });
    }

    setDragging(null);
    setOverLane(null);
  }, [docs]);

  // ── Zero-doc empty state ─────────────────────────────────────────────────────
  if (docs.length === 0) {
    return (
      <div style={{ maxWidth: 1200, margin: "0 auto", padding: "40px 24px 80px" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 32, flexWrap: "wrap", gap: 12 }}>
          <div>
            <p style={{ fontFamily: "var(--font-mono)", fontSize: 10, letterSpacing: "0.15em", textTransform: "uppercase", color: "#5C5648", marginBottom: 6 }}>Studio</p>
            <h1 style={{ fontFamily: "var(--font-display)", fontStyle: "italic", fontSize: 26, fontWeight: 400, color: "#F2EDE3", margin: 0 }}>Your pipeline.</h1>
          </div>
          <a href="/create" style={{ display: "flex", alignItems: "center", gap: 6, padding: "7px 16px", background: "#D4A24C", color: "#14110F", borderRadius: 8, fontFamily: "var(--font-sans)", fontSize: 13, fontWeight: 500, textDecoration: "none" }}>
            <span style={{ fontSize: 16, lineHeight: 1, marginTop: -1 }}>+</span>
            New page
          </a>
        </div>
        <div style={{ border: "1px dashed #262220", borderRadius: 12, padding: "64px 32px", textAlign: "center" }}>
          <p style={{ fontFamily: "var(--font-display)", fontStyle: "italic", fontSize: 20, color: "#5C5648", margin: "0 0 16px" }}>
            Nothing in the pipeline yet.
          </p>
          <a href="/create" style={{ fontFamily: "var(--font-mono)", fontSize: 10, letterSpacing: "0.12em", textTransform: "uppercase", color: "#D4A24C", textDecoration: "none" }}>
            Create your first page →
          </a>
        </div>
      </div>
    );
  }

  // ── Columns ──────────────────────────────────────────────────────────────────

  const byLane = Object.fromEntries(
    LANE_ORDER.map((lane) => [lane, docs.filter((d) => getLane(d) === lane)])
  ) as Record<Lane, StudioDoc[]>;

  // ── Scheduled docs for calendar ──────────────────────────────────────────────
  const scheduledDocs = docs.filter((d) => d.scheduled_publish_at);

  return (
    <div style={{ maxWidth: 1200, margin: "0 auto", padding: "40px 24px 80px" }}>

      {/* ── Header ─────────────────────────────────────────────────────────── */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 32, flexWrap: "wrap", gap: 12 }}>
        <div>
          <p style={{ fontFamily: "var(--font-mono)", fontSize: 10, letterSpacing: "0.15em", textTransform: "uppercase", color: "#5C5648", marginBottom: 6 }}>
            Studio
          </p>
          <h1 style={{ fontFamily: "var(--font-display)", fontStyle: "italic", fontSize: 26, fontWeight: 400, color: "#F2EDE3", margin: 0 }}>
            Your pipeline.
          </h1>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          {/* Anthologies link */}
          <a
            href="/studio/anthologies"
            style={{
              display:        "flex",
              alignItems:     "center",
              gap:            6,
              padding:        "6px 14px",
              background:     "#1C1815",
              border:         "1px solid #262220",
              color:          "#8A8275",
              borderRadius:   8,
              fontFamily:     "var(--font-mono)",
              fontSize:       11,
              letterSpacing:  "0.06em",
              textDecoration: "none",
              transition:     "color 0.15s, border-color 0.15s",
            }}
          >
            <svg width="13" height="13" viewBox="0 0 13 13" fill="none">
              <rect x="1" y="1" width="4" height="11" rx="1" stroke="currentColor" strokeWidth="1.2"/>
              <rect x="7" y="1" width="5" height="11" rx="1" stroke="currentColor" strokeWidth="1.2"/>
            </svg>
            Anthologies
          </a>

          {/* View toggle */}
          <div
            style={{
              display: "flex", alignItems: "center", gap: 2,
              background: "#1C1815", border: "1px solid #262220", borderRadius: 8,
              padding: 3,
            }}
          >
            {(["kanban", "calendar"] as const).map((v) => (
              <button
                key={v}
                onClick={() => setView(v)}
                style={{
                  fontFamily:    "var(--font-mono)",
                  fontSize:      10,
                  letterSpacing: "0.1em",
                  textTransform: "uppercase",
                  padding:       "5px 12px",
                  borderRadius:  6,
                  border:        "none",
                  cursor:        "pointer",
                  background:    view === v ? "#262220" : "transparent",
                  color:         view === v ? "#F2EDE3" : "#5C5648",
                  transition:    "all 0.15s",
                }}
              >
                {v === "kanban" ? "Kanban" : "Calendar"}
              </button>
            ))}
          </div>

          {/* New page CTA */}
          <a
            href="/create"
            style={{
              display:       "flex",
              alignItems:    "center",
              gap:           6,
              padding:       "7px 16px",
              background:    "#D4A24C",
              color:         "#14110F",
              borderRadius:  8,
              fontFamily:    "var(--font-sans)",
              fontSize:      13,
              fontWeight:    500,
              textDecoration: "none",
            }}
          >
            <span style={{ fontSize: 16, lineHeight: 1, marginTop: -1 }}>+</span>
            New page
          </a>
        </div>
      </div>

      {/* ── Views ──────────────────────────────────────────────────────────── */}
      {view === "kanban" ? (
        <KanbanView
          byLane={byLane}
          dragging={dragging}
          overLane={overLane}
          pending={pending}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
          onDrop={handleDrop}
          onDragOverLane={setOverLane}
          onSchedule={handleSchedule}
        />
      ) : (
        <CalendarView scheduledDocs={scheduledDocs} allDocs={docs} />
      )}
    </div>
  );
}

// ── KanbanView ─────────────────────────────────────────────────────────────────

function KanbanView({
  byLane,
  dragging,
  overLane,
  pending,
  onDragStart,
  onDragEnd,
  onDrop,
  onDragOverLane,
  onSchedule,
}: {
  byLane:         Record<Lane, StudioDoc[]>;
  dragging:       string | null;
  overLane:       Lane | null;
  pending:        Set<string>;
  onDragStart:    (id: string) => void;
  onDragEnd:      () => void;
  onDrop:         (lane: Lane) => void;
  onDragOverLane: (lane: Lane | null) => void;
  onSchedule:     (docId: string, scheduledAt: string | null) => void;
}) {
  return (
    <div style={{ overflowX: "auto", marginBottom: 8 }}>
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "repeat(4, minmax(220px, 1fr))",
        gap: 12,
        alignItems: "start",
        minWidth: 920,
      }}
    >
      {LANE_ORDER.map((lane) => {
        const cfg = LANE_CONFIG[lane];
        const cards = byLane[lane];
        const isOver = overLane === lane;
        const isScheduled = lane === "scheduled";

        return (
          <div
            key={lane}
            onDragOver={(e) => {
              if (!isScheduled) { e.preventDefault(); onDragOverLane(lane); }
            }}
            onDragLeave={(e) => {
              // Only clear when pointer truly leaves the column, not just enters a child card
              if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                onDragOverLane(null);
              }
            }}
            onDrop={(e) => { e.preventDefault(); onDrop(lane); }}
            style={{
              background:   isOver ? cfg.bg : "#0F0D0B",
              border:       `1px solid ${isOver ? cfg.accent + "55" : "#1C1815"}`,
              borderRadius: 12,
              padding:      12,
              minHeight:    200,
              transition:   "border-color 0.15s, background 0.15s",
              opacity:      isScheduled && dragging ? 0.5 : 1,
            }}
          >
            {/* Column header */}
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <div
                  style={{
                    width: 6, height: 6, borderRadius: "50%",
                    background: cfg.accent,
                    flexShrink: 0,
                  }}
                />
                <span style={{ fontFamily: "var(--font-mono)", fontSize: 10, letterSpacing: "0.12em", textTransform: "uppercase", color: cfg.accent }}>
                  {cfg.label}
                </span>
              </div>
              <span
                style={{
                  fontFamily: "var(--font-mono)", fontSize: 11,
                  color: "#3A342C",
                  background: "#1A1713",
                  borderRadius: 4,
                  padding: "1px 6px",
                }}
              >
                {cards.length}
              </span>
            </div>

            {/* Drop hint when empty */}
            {cards.length === 0 && !isScheduled && (
              <div
                style={{
                  border:       `1px dashed ${isOver ? cfg.accent + "66" : "#262220"}`,
                  borderRadius: 8,
                  padding:      "24px 12px",
                  textAlign:    "center",
                  color:        "#3A342C",
                  fontFamily:   "var(--font-mono)",
                  fontSize:     10,
                  letterSpacing: "0.1em",
                }}
              >
                {isOver ? "Drop here" : "Empty"}
              </div>
            )}

            {isScheduled && cards.length === 0 && (
              <div
                style={{
                  padding:    "24px 12px",
                  textAlign:  "center",
                  color:      "#3A342C",
                  fontFamily: "var(--font-serif)",
                  fontStyle:  "italic",
                  fontSize:   12,
                }}
              >
                Use ⏱ Schedule on a draft to set a publish date
              </div>
            )}

            {/* Cards */}
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {cards.map((doc) => (
                <KanbanCard
                  key={doc.id}
                  doc={doc}
                  lane={lane}
                  isPending={pending.has(doc.id)}
                  isDragging={dragging === doc.id}
                  onDragStart={onDragStart}
                  onDragEnd={onDragEnd}
                  onSchedule={onSchedule}
                />
              ))}
            </div>
          </div>
        );
      })}
    </div>
    </div>
  );
}

// ── KanbanCard ─────────────────────────────────────────────────────────────────

function KanbanCard({
  doc,
  lane,
  isPending,
  isDragging,
  onDragStart,
  onDragEnd,
  onSchedule,
}: {
  doc:        StudioDoc;
  lane:       Lane;
  isPending:  boolean;
  isDragging: boolean;
  onDragStart: (id: string) => void;
  onDragEnd:   () => void;
  onSchedule:  (docId: string, scheduledAt: string | null) => void;
}) {
  const cfg = LANE_CONFIG[lane];
  const [copied, setCopied]           = useState(false);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [scheduleVal, setScheduleVal]   = useState("");
  // B6: compute time labels only on client to avoid SSR hydration mismatch
  const [timeLabel, setTimeLabel]   = useState("");
  const [countdownLabel, setCdLabel] = useState("");
  useEffect(() => {
    setTimeLabel(relTime(doc.updated_at));
    if (doc.scheduled_publish_at) setCdLabel(countdown(doc.scheduled_publish_at));
  }, [doc.updated_at, doc.scheduled_publish_at]);

  // Build a default datetime-local value rounded up to the next hour
  function defaultScheduleVal(): string {
    const d = new Date();
    d.setHours(d.getHours() + 1, 0, 0, 0);
    // datetime-local format: YYYY-MM-DDTHH:MM
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:00`;
  }

  function handleScheduleConfirm() {
    if (!scheduleVal) return;
    const iso = new Date(scheduleVal).toISOString();
    onSchedule(doc.id, iso);
    setScheduleOpen(false);
    setScheduleVal("");
  }

  function handleClearSchedule() {
    onSchedule(doc.id, null);
  }

  const editorHref = `/editor/${doc.id}`;
  const readerHref = doc.content_state === "public" ? `/read/${doc.id}` : (doc.draft_token ? `/read/${doc.id}?token=${doc.draft_token}` : null);

  return (
    <div
      draggable
      onDragStart={() => onDragStart(doc.id)}
      onDragEnd={onDragEnd}
      style={{
        background:   "#14110F",
        border:       `1px solid ${isDragging ? cfg.accent + "55" : "#262220"}`,
        borderRadius: 10,
        padding:      "12px 14px",
        cursor:       "grab",
        opacity:      isDragging ? 0.4 : isPending ? 0.7 : 1,
        transition:   "opacity 0.15s, border-color 0.15s",
        userSelect:   "none",
      }}
    >
      {/* Top row: format chip + actions */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
        <span
          style={{
            fontFamily:    "var(--font-mono)",
            fontSize:      8.5,
            letterSpacing: "0.1em",
            textTransform: "uppercase",
            padding:       "2px 6px",
            borderRadius:  3,
            background:    FORMAT_COLOR[doc.format] ?? "#1C1815",
            color:         FORMAT_FG[doc.format]    ?? "#8A8275",
          }}
        >
          {FORMAT_LABEL[doc.format] ?? doc.format}
        </span>

        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          {isPending && (
            <span style={{ fontFamily: "var(--font-mono)", fontSize: 8, color: "#5C5648", letterSpacing: "0.08em" }}>
              saving…
            </span>
          )}
          <a
            href={editorHref}
            onClick={(e) => e.stopPropagation()}
            style={{ color: "#5C5648", textDecoration: "none", lineHeight: 1, fontSize: 12 }}
            title="Open in editor"
          >
            ✏
          </a>
          {readerHref && (
            <a
              href={readerHref}
              onClick={(e) => e.stopPropagation()}
              style={{ color: "#5C5648", textDecoration: "none", lineHeight: 1, fontSize: 11 }}
              title="Open reader"
            >
              ↗
            </a>
          )}
        </div>
      </div>

      {/* Title */}
      <p
        style={{
          fontFamily:   "var(--font-serif)",
          fontSize:     13,
          fontStyle:    doc.title === "Untitled" ? "italic" : "normal",
          color:        doc.title === "Untitled" ? "#5C5648" : "#C4BBA9",
          margin:       "0 0 8px",
          lineHeight:   1.35,
          overflow:     "hidden",
          display:      "-webkit-box",
          WebkitLineClamp: 2,
          WebkitBoxOrient: "vertical",
        }}
      >
        {doc.title}
      </p>

      {/* Meta row */}
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <span style={{ fontFamily: "var(--font-mono)", fontSize: 9.5, color: "#3A342C" }}>
          {formatWords(doc.word_count)}
        </span>
        <span suppressHydrationWarning style={{ fontFamily: "var(--font-mono)", fontSize: 9.5, color: "#3A342C" }}>
          {timeLabel}
        </span>
      </div>

      {/* Lane-specific extra info */}
      {lane === "scheduled" && doc.scheduled_publish_at && (
        <div
          style={{
            marginTop:  8,
            padding:    "4px 8px",
            background: "#1C1508",
            borderRadius: 6,
            display:    "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap:        5,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
            <span style={{ fontSize: 10 }}>⏱</span>
            <span suppressHydrationWarning style={{ fontFamily: "var(--font-mono)", fontSize: 9.5, color: "#D4A24C", letterSpacing: "0.06em" }}>
              {countdownLabel ? `Publishes in ${countdownLabel}` : ""}
            </span>
          </div>
          <button
            onClick={(e) => { e.stopPropagation(); handleClearSchedule(); }}
            style={{
              background:    "transparent",
              border:        "none",
              cursor:        "pointer",
              fontFamily:    "var(--font-mono)",
              fontSize:      8.5,
              color:         "#5C5648",
              letterSpacing: "0.06em",
              padding:       "1px 4px",
            }}
            title="Clear schedule"
          >
            ✕ clear
          </button>
        </div>
      )}

      {/* Draft lane — schedule date picker */}
      {lane === "draft" && (
        <div style={{ marginTop: 8 }}>
          {scheduleOpen ? (
            <div
              onClick={(e) => e.stopPropagation()}
              style={{ display: "flex", flexDirection: "column", gap: 5 }}
            >
              <input
                type="datetime-local"
                value={scheduleVal}
                onChange={(e) => setScheduleVal(e.target.value)}
                min={new Date().toISOString().slice(0, 16)}
                style={{
                  fontFamily:    "var(--font-mono)",
                  fontSize:      10,
                  color:         "#C4BBA9",
                  background:    "#1A1713",
                  border:        "1px solid #332C25",
                  borderRadius:  4,
                  padding:       "4px 6px",
                  outline:       "none",
                  width:         "100%",
                  boxSizing:     "border-box",
                  colorScheme:   "dark",
                }}
              />
              <div style={{ display: "flex", gap: 4 }}>
                <button
                  onClick={() => handleScheduleConfirm()}
                  disabled={!scheduleVal}
                  style={{
                    fontFamily:    "var(--font-mono)",
                    fontSize:      8.5,
                    letterSpacing: "0.08em",
                    textTransform: "uppercase",
                    color:         "#14110F",
                    background:    scheduleVal ? "#D4A24C" : "#3A342C",
                    border:        "none",
                    borderRadius:  4,
                    padding:       "3px 8px",
                    cursor:        scheduleVal ? "pointer" : "default",
                    transition:    "background 0.15s",
                  }}
                >
                  Confirm
                </button>
                <button
                  onClick={() => { setScheduleOpen(false); setScheduleVal(""); }}
                  style={{
                    fontFamily:    "var(--font-mono)",
                    fontSize:      8.5,
                    letterSpacing: "0.08em",
                    textTransform: "uppercase",
                    color:         "#5C5648",
                    background:    "transparent",
                    border:        "1px solid #262220",
                    borderRadius:  4,
                    padding:       "3px 8px",
                    cursor:        "pointer",
                  }}
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <button
              onClick={(e) => {
                e.stopPropagation();
                setScheduleVal(defaultScheduleVal());
                setScheduleOpen(true);
              }}
              style={{
                fontFamily:    "var(--font-mono)",
                fontSize:      8.5,
                letterSpacing: "0.08em",
                textTransform: "uppercase",
                color:         "#5C5648",
                background:    "transparent",
                border:        "1px solid #262220",
                borderRadius:  4,
                padding:       "3px 8px",
                cursor:        "pointer",
                transition:    "color 0.15s, border-color 0.15s",
              }}
              onMouseEnter={(e) => {
                (e.currentTarget as HTMLElement).style.color = "#D4A24C";
                (e.currentTarget as HTMLElement).style.borderColor = "#3A2E14";
              }}
              onMouseLeave={(e) => {
                (e.currentTarget as HTMLElement).style.color = "#5C5648";
                (e.currentTarget as HTMLElement).style.borderColor = "#262220";
              }}
              title="Schedule a publish date"
            >
              ⏱ Schedule
            </button>
          )}
        </div>
      )}

      {lane === "public" && (doc.highlights > 0 || doc.bookmarks > 0) && (
        <div style={{ marginTop: 8, display: "flex", alignItems: "center", gap: 10 }}>
          {doc.highlights > 0 && (
            <span style={{ fontFamily: "var(--font-mono)", fontSize: 9.5, color: "#5C5648" }}>
              ✦ {doc.highlights}
            </span>
          )}
          {doc.bookmarks > 0 && (
            <span style={{ fontFamily: "var(--font-mono)", fontSize: 9.5, color: "#5C5648" }}>
              ★ {doc.bookmarks}
            </span>
          )}
        </div>
      )}

      {lane === "draft" && doc.draft_token && (
        <div style={{ marginTop: 8 }}>
          <button
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              const url = `${window.location.origin}/read/${doc.id}?token=${doc.draft_token}`;
              navigator.clipboard.writeText(url).then(() => {
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
              }).catch(() => {
                // Fallback: select a temporary input
                const inp = document.createElement("input");
                inp.value = url;
                document.body.appendChild(inp);
                inp.select();
                document.execCommand("copy");
                document.body.removeChild(inp);
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
              });
            }}
            style={{
              fontFamily:    "var(--font-mono)",
              fontSize:      8.5,
              letterSpacing: "0.08em",
              textTransform: "uppercase",
              color:         copied ? "#7A9472" : "#5C5648",
              background:    "transparent",
              border:        `1px solid ${copied ? "#2A3022" : "#262220"}`,
              borderRadius:  4,
              padding:       "3px 8px",
              cursor:        "pointer",
              transition:    "color 0.15s, border-color 0.15s",
            }}
            title="Copy share link"
          >
            {copied ? "Copied ✓" : "Copy share link"}
          </button>
        </div>
      )}
    </div>
  );
}

// ── CalendarView ───────────────────────────────────────────────────────────────

function CalendarView({ scheduledDocs, allDocs }: { scheduledDocs: StudioDoc[]; allDocs: StudioDoc[] }) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  // Build 30-day grid starting from today (Mon-aligned)
  // Find Monday on or before today
  const startDay = new Date(today);
  const dow = (startDay.getDay() + 6) % 7; // 0=Mon
  startDay.setDate(startDay.getDate() - dow);

  // We need enough weeks to cover 30 days from today
  const endDay = new Date(today);
  endDay.setDate(today.getDate() + 29);

  // Find Sunday on or after endDay
  const endSunday = new Date(endDay);
  const dowEnd = endSunday.getDay();
  if (dowEnd !== 0) endSunday.setDate(endSunday.getDate() + (7 - dowEnd));

  const weeks: Date[][] = [];
  const cursor = new Date(startDay);
  while (cursor <= endSunday) {
    const week: Date[] = [];
    for (let i = 0; i < 7; i++) {
      week.push(new Date(cursor));
      cursor.setDate(cursor.getDate() + 1);
    }
    weeks.push(week);
  }

  // Map scheduled docs by date string
  const scheduledByDate = new Map<string, StudioDoc[]>();
  for (const doc of scheduledDocs) {
    if (!doc.scheduled_publish_at) continue;
    const d = new Date(doc.scheduled_publish_at);
    const key = toDateStr(d);
    scheduledByDate.set(key, [...(scheduledByDate.get(key) ?? []), doc]);
  }

  const todayStr = toDateStr(today);
  const DAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

  return (
    <div>
      {/* Summary */}
      <div style={{ marginBottom: 24, display: "flex", gap: 24 }}>
        <div>
          <p style={{ fontFamily: "var(--font-mono)", fontSize: 9, letterSpacing: "0.12em", textTransform: "uppercase", color: "#5C5648", margin: "0 0 4px" }}>Scheduled</p>
          <p style={{ fontFamily: "var(--font-display)", fontStyle: "italic", fontSize: 24, color: "#D4A24C", margin: 0 }}>{scheduledDocs.length}</p>
        </div>
        <div>
          <p style={{ fontFamily: "var(--font-mono)", fontSize: 9, letterSpacing: "0.12em", textTransform: "uppercase", color: "#5C5648", margin: "0 0 4px" }}>Total docs</p>
          <p style={{ fontFamily: "var(--font-display)", fontStyle: "italic", fontSize: 24, color: "#F2EDE3", margin: 0 }}>{allDocs.length}</p>
        </div>
      </div>

      {/* Calendar grid */}
      <div
        style={{
          background:   "#0F0D0B",
          border:       "1px solid #1C1815",
          borderRadius: 12,
          overflow:     "hidden",
        }}
      >
        {/* Day labels */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", borderBottom: "1px solid #1C1815" }}>
          {DAY_LABELS.map((d) => (
            <div
              key={d}
              style={{
                padding:       "10px 0",
                textAlign:     "center",
                fontFamily:    "var(--font-mono)",
                fontSize:      9,
                letterSpacing: "0.1em",
                textTransform: "uppercase",
                color:         "#3A342C",
              }}
            >
              {d}
            </div>
          ))}
        </div>

        {/* Weeks */}
        {weeks.map((week, wi) => (
          <div
            key={wi}
            style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", borderBottom: "1px solid #1C1815" }}
          >
            {week.map((day) => {
              const key      = toDateStr(day);
              const isToday  = key === todayStr;
              const isPast   = day < today;
              const inRange  = day >= today && day <= endDay;
              const docsHere = scheduledByDate.get(key) ?? [];

              return (
                <div
                  key={key}
                  style={{
                    minHeight:  80,
                    padding:    "8px 10px",
                    borderRight: "1px solid #1C1815",
                    background: isToday ? "#1A1713" : "transparent",
                    opacity:    isPast ? 0.35 : 1,
                  }}
                >
                  {/* Day number */}
                  <div
                    style={{
                      fontFamily:    "var(--font-mono)",
                      fontSize:      11,
                      color:         isToday ? "#D4A24C" : inRange ? "#8A8275" : "#3A342C",
                      fontWeight:    isToday ? 600 : 400,
                      marginBottom:  docsHere.length ? 6 : 0,
                    }}
                  >
                    {day.getDate()}
                  </div>

                  {/* Scheduled doc chips */}
                  {docsHere.map((doc) => (
                    <a
                      key={doc.id}
                      href={`/editor/${doc.id}`}
                      style={{
                        display:        "block",
                        fontFamily:     "var(--font-sans)",
                        fontSize:       10,
                        color:          "#14110F",
                        background:     "#D4A24C",
                        borderRadius:   4,
                        padding:        "2px 5px",
                        marginBottom:   3,
                        overflow:       "hidden",
                        textOverflow:   "ellipsis",
                        whiteSpace:     "nowrap",
                        textDecoration: "none",
                        maxWidth:       "100%",
                      }}
                      title={doc.title}
                    >
                      {doc.title}
                    </a>
                  ))}
                </div>
              );
            })}
          </div>
        ))}
      </div>

      {/* Legend */}
      {scheduledDocs.length === 0 && (
        <p style={{ fontFamily: "var(--font-serif)", fontStyle: "italic", fontSize: 13, color: "#3A342C", textAlign: "center", marginTop: 24 }}>
          No scheduled documents — set a publish date from the editor.
        </p>
      )}
    </div>
  );
}

// ── Util ───────────────────────────────────────────────────────────────────────

function toDateStr(d: Date): string {
  const y  = d.getFullYear();
  const m  = String(d.getMonth() + 1).padStart(2, "0");
  const dy = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${dy}`;
}
