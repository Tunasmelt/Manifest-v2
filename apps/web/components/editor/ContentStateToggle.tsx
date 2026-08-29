"use client";

import { useState, useTransition } from "react";
import { updateContentState, updateDocumentMood } from "@/lib/actions/publish";
import { MoodPicker, type MoodTag } from "./MoodPicker";
import type { Database } from "@manifest/db/types";

type ContentState = Database["public"]["Tables"]["documents"]["Row"]["content_state"];

// Visual state extends DB state to include the "scheduled" derived state
type VisualState = ContentState | "scheduled";

type Props = {
  documentId: string;
  initialState: ContentState;
  draftToken: string | null;
  /** ISO string when this document is scheduled to publish; null otherwise */
  scheduledAt?: string | null;
  /** Called after a successful state transition with the new state value. */
  onStateChange?: (newState: ContentState) => void;
};

// ── Visual state palette ──────────────────────────────────────────────────────

const STATE_CONFIG: Record<
  VisualState,
  { label: string; pillBg: string; pillFg: string; dot: string; description: string }
> = {
  private: {
    label:       "Private",
    pillBg:      "rgba(138,130,117,0.14)",
    pillFg:      "#A89F8E",
    dot:         "#8A8275",
    description: "Only you can see this",
  },
  draft: {
    label:       "Draft",
    pillBg:      "rgba(122,148,114,0.14)",
    pillFg:      "#A8C29F",
    dot:         "#7A9472",
    description: "Share with a private link",
  },
  scheduled: {
    label:       "Scheduled",
    pillBg:      "rgba(212,162,76,0.14)",
    pillFg:      "#D4A24C",
    dot:         "#D4A24C",
    description: "Will publish automatically",
  },
  public: {
    label:       "Published",
    pillBg:      "rgba(199,90,58,0.16)",
    pillFg:      "#E08263",
    dot:         "#C75A3A",
    description: "Visible to everyone",
  },
};

const NEXT_STATE: Record<ContentState, ContentState | null> = {
  private: "draft",
  draft:   "public",
  public:  null,
};

const PREV_STATE: Record<ContentState, ContentState | null> = {
  private: null,
  draft:   "private",
  public:  "draft",
};

export function ContentStateToggle({
  documentId,
  initialState,
  draftToken: initialToken,
  scheduledAt,
  onStateChange,
}: Props) {
  const [state, setState]         = useState<ContentState>(initialState);
  const [token, setToken]         = useState<string | null>(initialToken);
  const [showMenu, setShowMenu]   = useState(false);
  const [copied, setCopied]       = useState(false);
  const [error, setError]         = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  // Mood picker — shown as an interstitial when transitioning to public
  const [showMoodPicker, setShowMoodPicker] = useState(false);
  const [pendingMood,    setPendingMood]    = useState<MoodTag | null>(null);

  // Derive visual state: if draft + scheduled, show "scheduled" pill
  const visualState: VisualState =
    state === "draft" && scheduledAt ? "scheduled" : state;

  const cfg       = STATE_CONFIG[visualState];
  const nextState = NEXT_STATE[state];
  const prevState = PREV_STATE[state];

  async function transition(to: ContentState, mood?: MoodTag | null) {
    setError(null);
    startTransition(async () => {
      // Save mood first (best-effort, non-blocking on failure)
      if (to === "public" && mood !== undefined) {
        void updateDocumentMood(documentId, mood ?? null);
      }
      const res = await updateContentState(documentId, to);
      if ("error" in res && res.error) {
        setError(res.error);
      } else if ("newState" in res) {
        const next = res.newState as ContentState;
        setState(next);
        if (res.draftToken) setToken(res.draftToken);
        onStateChange?.(next);
      }
      setShowMoodPicker(false);
      setShowMenu(false);
    });
  }

  /** Called when "Move to Published" is clicked — show mood picker first */
  function handlePublishClick() {
    setPendingMood(null);
    setShowMoodPicker(true);
  }

  function copyDraftLink() {
    if (!token) return;
    const url = `${window.location.origin}/read/${documentId}?token=${token}`;
    navigator.clipboard.writeText(url).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  return (
    <div className="relative">
      {/* ── Pill badge / trigger ──────────────────────────────────────────── */}
      <button
        onClick={() => setShowMenu((v) => !v)}
        disabled={isPending}
        style={{
          display:      "inline-flex",
          alignItems:   "center",
          gap:          6,
          padding:      "4px 10px",
          borderRadius: 99,
          background:   cfg.pillBg,
          color:        cfg.pillFg,
          border:       `0.5px solid ${cfg.pillFg}33`,
          fontFamily:   "var(--font-sans)",
          fontSize:     10.5,
          fontWeight:   500,
          letterSpacing: "0.04em",
          textTransform: "uppercase",
          cursor:       isPending ? "wait" : "pointer",
          opacity:      isPending ? 0.6 : 1,
          transition:   "opacity 0.15s",
          whiteSpace:   "nowrap",
        }}
      >
        <span style={{ width: 5, height: 5, borderRadius: 99, background: cfg.dot, flexShrink: 0, display: "inline-block" }} />
        {isPending ? "Saving…" : cfg.label}
        <ChevronDown color={cfg.pillFg} />
      </button>

      {/* ── Dropdown ─────────────────────────────────────────────────────── */}
      {showMenu && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => { setShowMenu(false); setShowMoodPicker(false); }} />
          <div
            className="absolute right-0 top-full mt-1.5 z-50 w-64 overflow-hidden"
            style={{
              background:   "#1C1815",
              border:       "1px solid #332C25",
              borderRadius: 12,
              boxShadow:    "0 12px 32px rgba(0,0,0,0.6)",
            }}
          >
            {/* Current state info */}
            <div style={{ padding: "12px 16px", borderBottom: "1px solid #332C25" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
                <span style={{ width: 7, height: 7, borderRadius: 99, background: cfg.dot, display: "inline-block" }} />
                <span style={{ fontSize: 13, fontWeight: 600, color: "#F2EDE3", fontFamily: "var(--font-sans)" }}>
                  {cfg.label}
                </span>
              </div>
              <p style={{ fontSize: 11.5, color: "#8A8275", fontFamily: "var(--font-sans)", margin: 0 }}>
                {cfg.description}
              </p>
              {/* Scheduled time display */}
              {scheduledAt && state === "draft" && (
                <p style={{ fontSize: 10.5, color: "#D4A24C", fontFamily: "var(--font-mono)", marginTop: 4, letterSpacing: "0.04em" }}>
                  {new Date(scheduledAt).toLocaleString(undefined, {
                    month: "short", day: "numeric", hour: "2-digit", minute: "2-digit",
                  })}
                </p>
              )}
            </div>

            {/* Actions — or mood picker interstitial */}
            {showMoodPicker ? (
              <MoodPicker
                selected={pendingMood}
                onChange={setPendingMood}
                onPublish={() => void transition("public", pendingMood)}
                onSkip={() => void transition("public", null)}
                isPending={isPending}
              />
            ) : (
            <div style={{ padding: 8, display: "flex", flexDirection: "column", gap: 2 }}>
              {nextState && (
                <MenuButton
                  onClick={nextState === "public" ? handlePublishClick : () => void transition(nextState)}
                  dot={STATE_CONFIG[nextState].dot}
                >
                  Move to <strong style={{ color: "#F2EDE3" }}>{STATE_CONFIG[nextState].label}</strong>
                </MenuButton>
              )}

              {prevState && (
                <MenuButton
                  onClick={() => void transition(prevState)}
                  icon={<RollbackIcon />}
                  muted
                >
                  Roll back to {STATE_CONFIG[prevState].label}
                </MenuButton>
              )}

              {(state === "draft" || state === "public") && token && (
                <>
                  <div style={{ height: 1, background: "#332C25", margin: "4px 4px" }} />
                  <MenuButton onClick={copyDraftLink} icon={<LinkIcon />}>
                    {copied ? (
                      <span style={{ color: "#D4A24C", fontWeight: 500 }}>Copied!</span>
                    ) : (
                      "Copy draft link"
                    )}
                  </MenuButton>
                </>
              )}
            </div>
            )} {/* end showMoodPicker ternary */}

            {error && !showMoodPicker && (
              <p style={{ padding: "0 16px 12px", fontSize: 11, color: "#C75A3A", fontFamily: "var(--font-sans)", margin: 0 }}>
                {error}
              </p>
            )}
          </div>
        </>
      )}
    </div>
  );
}

// ── Sub-components ────────────────────────────────────────────────────────────

function MenuButton({
  onClick,
  children,
  dot,
  icon,
  muted = false,
}: {
  onClick: () => void;
  children: React.ReactNode;
  dot?: string;
  icon?: React.ReactNode;
  muted?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      style={{
        width:       "100%",
        display:     "flex",
        alignItems:  "center",
        gap:         8,
        padding:     "7px 12px",
        fontSize:    13,
        textAlign:   "left",
        borderRadius: 8,
        background:  "transparent",
        border:      "none",
        color:       muted ? "#8A8275" : "#C4BBA9",
        fontFamily:  "var(--font-sans)",
        cursor:      "pointer",
        transition:  "background 0.1s, color 0.1s",
      }}
      onMouseEnter={(e) => {
        (e.currentTarget as HTMLElement).style.background = "#26211C";
        (e.currentTarget as HTMLElement).style.color = "#F2EDE3";
      }}
      onMouseLeave={(e) => {
        (e.currentTarget as HTMLElement).style.background = "transparent";
        (e.currentTarget as HTMLElement).style.color = muted ? "#8A8275" : "#C4BBA9";
      }}
    >
      {dot && <span style={{ width: 7, height: 7, borderRadius: 99, background: dot, flexShrink: 0, display: "inline-block" }} />}
      {icon && <span style={{ flexShrink: 0, display: "flex" }}>{icon}</span>}
      <span>{children}</span>
    </button>
  );
}

function ChevronDown({ color }: { color: string }) {
  return (
    <svg width="10" height="10" viewBox="0 0 10 10" fill="none" style={{ opacity: 0.7, flexShrink: 0 }}>
      <path d="M2 3.5l3 3 3-3" stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function RollbackIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
      <path d="M2 5h6a4 4 0 010 8H4M2 5l3-3M2 5l3 3" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function LinkIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
      <path d="M5.5 8.5a3.5 3.5 0 005 0l1.5-1.5a3.5 3.5 0 00-5-5L5.5 3.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
      <path d="M8.5 5.5a3.5 3.5 0 00-5 0L2 7a3.5 3.5 0 005 5l1.5-1.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  );
}
