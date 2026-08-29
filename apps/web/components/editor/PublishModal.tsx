"use client";

import { useState, useTransition } from "react";
import { updateContentState } from "@/lib/actions/publish";
import { schedulePublish, cancelScheduledPublish } from "@/lib/actions/publish";
import { MoodPicker, type MoodTag } from "./MoodPicker";
import type { Database } from "@manifest/db/types";

type ContentState = Database["public"]["Tables"]["documents"]["Row"]["content_state"];

type Props = {
  documentId:  string;
  state:       ContentState;
  draftToken:  string | null;
  scheduledAt: string | null;
  onStateChange:  (newState: ContentState) => void;
  onScheduled:    (iso: string) => void;
  onCancelled:    () => void;
  onClose:        () => void;
};

// ─── helpers ────────────────────────────────────────────────────────────────

function toDatetimeLocal(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

function formatDate(iso: string) {
  try {
    return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(iso));
  } catch {
    return iso;
  }
}

// ─── Component ───────────────────────────────────────────────────────────────

export function PublishModal({
  documentId,
  state,
  draftToken,
  scheduledAt: initialScheduledAt,
  onStateChange,
  onScheduled,
  onCancelled,
  onClose,
}: Props) {
  const [isPending, startTransition]   = useTransition();
  const [error, setError]              = useState<string | null>(null);
  const [showMoodPicker, setShowMoodPicker] = useState(false);
  const [pendingMood, setPendingMood]  = useState<MoodTag | null>(null);

  const [scheduleMode, setScheduleMode]     = useState<"now" | "later">(initialScheduledAt ? "later" : "now");
  const [scheduledAt, setScheduledAt]       = useState<string | null>(initialScheduledAt);
  const [dateInput, setDateInput] = useState(() => {
    if (initialScheduledAt) return toDatetimeLocal(new Date(initialScheduledAt));
    const d = new Date();
    d.setDate(d.getDate() + 7);
    return toDatetimeLocal(d);
  });
  const [dateError, setDateError]  = useState<string | null>(null);
  const [copyDone, setCopyDone]    = useState(false);

  // ── State definitions ──────────────────────────────────────────────────────

  const STATES: { id: ContentState; label: string; desc: string; dot: string }[] = [
    { id: "private",  label: "Private",           desc: "Only you can see this",          dot: "#8A8275" },
    { id: "draft",    label: "Draft (link only)",  desc: "Visible via private share link", dot: "#7A9472" },
    { id: "public",   label: "Published",          desc: "Visible to everyone",            dot: "#C75A3A" },
  ];

  // ── Actions ────────────────────────────────────────────────────────────────

  function handleStateChange(to: ContentState, mood?: MoodTag | null) {
    setError(null);
    startTransition(async () => {
      const res = await updateContentState(documentId, to);
      if ("error" in res && res.error) {
        setError(res.error);
      } else if ("newState" in res) {
        onStateChange(res.newState as ContentState);
        if (to !== "draft") onCancelled(); // clear schedule
        onClose();
      }
      setShowMoodPicker(false);
    });
  }

  function handleSaveSchedule() {
    setDateError(null);
    const d = new Date(dateInput);
    if (isNaN(d.getTime()) || d <= new Date()) {
      setDateError("Please choose a future date and time.");
      return;
    }
    startTransition(async () => {
      const iso = d.toISOString();
      const res = await schedulePublish(documentId, iso);
      if ("error" in res && res.error) {
        setDateError(res.error);
      } else {
        setScheduledAt(iso);
        onScheduled(iso);
        onClose();
      }
    });
  }

  function handleCancelSchedule() {
    startTransition(async () => {
      const res = await cancelScheduledPublish(documentId);
      if ("error" in res && res.error) {
        setError(res.error);
      } else {
        setScheduledAt(null);
        onCancelled();
      }
    });
  }

  function copyLink() {
    if (!draftToken) return;
    const url = `${window.location.origin}/read/${documentId}?token=${draftToken}`;
    navigator.clipboard.writeText(url).then(() => {
      setCopyDone(true);
      setTimeout(() => setCopyDone(false), 2000);
    });
  }

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 z-50"
        style={{ background: "rgba(0,0,0,0.6)" }}
        onClick={onClose}
      />

      {/* Modal */}
      <div
        className="fixed z-50 flex flex-col"
        style={{
          top:          "50%",
          left:         "50%",
          transform:    "translate(-50%, -50%)",
          width:        "min(520px, calc(100vw - 32px))",
          maxHeight:    "calc(100vh - 48px)",
          background:   "#1C1815",
          border:       "1px solid #332C25",
          borderRadius: 16,
          boxShadow:    "0 24px 80px rgba(0,0,0,0.7)",
          overflowY:    "auto",
        }}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between shrink-0"
          style={{
            padding:      "18px 24px",
            borderBottom: "1px solid #332C25",
          }}
        >
          <span style={{ fontFamily: "var(--font-serif)", fontSize: 15, fontWeight: 600, color: "#F2EDE3" }}>
            Publish settings
          </span>
          <button
            onClick={onClose}
            style={{ color: "#5C5648", background: "none", border: "none", cursor: "pointer", fontSize: 20, lineHeight: 1, padding: "0 2px" }}
            onMouseEnter={(e) => ((e.currentTarget as HTMLElement).style.color = "#C4BBA9")}
            onMouseLeave={(e) => ((e.currentTarget as HTMLElement).style.color = "#5C5648")}
          >
            ×
          </button>
        </div>

        {showMoodPicker ? (
          <div style={{ padding: "8px 0" }}>
            <MoodPicker
              selected={pendingMood}
              onChange={setPendingMood}
              onPublish={() => void handleStateChange("public", pendingMood)}
              onSkip={() => void handleStateChange("public", null)}
              isPending={isPending}
            />
          </div>
        ) : (
          <div style={{ padding: "0 24px 24px" }}>

            {/* ── Section 1: For whom ────────────────────────────────────── */}
            <Section label="For whom">
              <div className="flex flex-col gap-2">
                {STATES.map((s) => {
                  const isActive = state === s.id;
                  return (
                    <button
                      key={s.id}
                      disabled={isPending}
                      onClick={() => {
                        if (isActive) return;
                        if (s.id === "public") { setShowMoodPicker(true); return; }
                        void handleStateChange(s.id);
                      }}
                      style={{
                        display:      "flex",
                        alignItems:   "center",
                        gap:          12,
                        padding:      "11px 14px",
                        borderRadius: 10,
                        border:       isActive ? `1px solid ${s.dot}44` : "1px solid #332C25",
                        background:   isActive ? `${s.dot}14` : "transparent",
                        cursor:       isActive || isPending ? "default" : "pointer",
                        textAlign:    "left",
                        width:        "100%",
                        transition:   "background 0.1s, border-color 0.1s",
                      }}
                      onMouseEnter={(e) => {
                        if (!isActive && !isPending) (e.currentTarget as HTMLElement).style.background = "#26211C";
                      }}
                      onMouseLeave={(e) => {
                        if (!isActive) (e.currentTarget as HTMLElement).style.background = "transparent";
                      }}
                    >
                      {/* Radio-like circle */}
                      <span style={{
                        width:        16,
                        height:       16,
                        borderRadius: 99,
                        border:       isActive ? `5px solid ${s.dot}` : "1.5px solid #5C5648",
                        flexShrink:   0,
                        display:      "inline-block",
                        transition:   "border-color 0.1s",
                      }} />

                      <span>
                        <span style={{ display: "block", fontFamily: "var(--font-sans)", fontSize: 13, fontWeight: isActive ? 600 : 400, color: isActive ? "#F2EDE3" : "#C4BBA9" }}>
                          {s.label}
                        </span>
                        <span style={{ display: "block", fontFamily: "var(--font-sans)", fontSize: 11, color: "#5C5648", marginTop: 1 }}>
                          {s.desc}
                        </span>
                      </span>

                      {isActive && (
                        <span style={{ marginLeft: "auto", fontFamily: "var(--font-mono)", fontSize: 9, color: s.dot, letterSpacing: "0.1em" }}>
                          CURRENT
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Draft share link */}
              {(state === "draft" || state === "public") && draftToken && (
                <button
                  onClick={copyLink}
                  style={{
                    marginTop:    12,
                    display:      "flex",
                    alignItems:   "center",
                    gap:          6,
                    padding:      "7px 12px",
                    borderRadius: 8,
                    background:   "transparent",
                    border:       "0.5px solid #332C25",
                    color:        copyDone ? "#D4A24C" : "#8A8275",
                    fontFamily:   "var(--font-mono)",
                    fontSize:     10,
                    letterSpacing: "0.06em",
                    cursor:       "pointer",
                    transition:   "color 0.1s",
                  }}
                >
                  <LinkIcon />
                  {copyDone ? "Copied!" : "Copy share link"}
                </button>
              )}
            </Section>

            {/* ── Section 2: When ────────────────────────────────────────── */}
            {state !== "public" && (
              <Section label="When">
                {/* Toggle: Now / Schedule */}
                <div className="flex gap-2 mb-4">
                  {([["now", "Publish now"], ["later", "Schedule"]] as const).map(([mode, label]) => (
                    <button
                      key={mode}
                      onClick={() => setScheduleMode(mode)}
                      style={{
                        flex:         1,
                        padding:      "7px 0",
                        borderRadius: 8,
                        background:   scheduleMode === mode ? "rgba(212,162,76,0.1)" : "transparent",
                        border:       scheduleMode === mode ? "0.5px solid rgba(212,162,76,0.35)" : "0.5px solid #332C25",
                        color:        scheduleMode === mode ? "#D4A24C" : "#8A8275",
                        fontFamily:   "var(--font-sans)",
                        fontSize:     12,
                        cursor:       "pointer",
                        transition:   "background 0.1s, border-color 0.1s, color 0.1s",
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {scheduleMode === "now" && state !== "private" && (
                  <div style={{ display: "flex", gap: 8 }}>
                    <button
                      disabled={isPending}
                      onClick={() => void handleStateChange("public")}
                      style={{
                        flex:         1,
                        padding:      "9px 0",
                        borderRadius: 10,
                        background:   "#D4A24C",
                        color:        "#14110F",
                        fontFamily:   "var(--font-sans)",
                        fontSize:     13,
                        fontWeight:   600,
                        border:       "none",
                        cursor:       isPending ? "wait" : "pointer",
                        opacity:      isPending ? 0.6 : 1,
                      }}
                    >
                      {isPending ? "Publishing…" : "Publish now"}
                    </button>
                  </div>
                )}

                {scheduleMode === "now" && state === "private" && (
                  <p style={{ fontFamily: "var(--font-sans)", fontSize: 12, color: "#5C5648", lineHeight: 1.5 }}>
                    Move to <strong style={{ color: "#C4BBA9" }}>Draft</strong> first (above), then publish.
                  </p>
                )}

                {scheduleMode === "later" && (
                  <div className="flex flex-col gap-3">
                    {scheduledAt && (
                      <div
                        className="flex items-center justify-between"
                        style={{
                          padding:      "8px 12px",
                          borderRadius: 8,
                          background:   "rgba(212,162,76,0.08)",
                          border:       "0.5px solid rgba(212,162,76,0.25)",
                        }}
                      >
                        <span style={{ fontFamily: "var(--font-mono)", fontSize: 10, color: "#D4A24C", letterSpacing: "0.04em" }}>
                          ⏱ {formatDate(scheduledAt)}
                        </span>
                        <button
                          onClick={handleCancelSchedule}
                          disabled={isPending}
                          style={{ fontFamily: "var(--font-mono)", fontSize: 9.5, color: "#5C5648", background: "none", border: "none", cursor: "pointer", letterSpacing: "0.06em" }}
                          onMouseEnter={(e) => ((e.currentTarget as HTMLElement).style.color = "#C75A3A")}
                          onMouseLeave={(e) => ((e.currentTarget as HTMLElement).style.color = "#5C5648")}
                        >
                          Cancel schedule
                        </button>
                      </div>
                    )}

                    <div>
                      <label style={{ display: "block", fontFamily: "var(--font-mono)", fontSize: 9.5, letterSpacing: "0.14em", color: "#5C5648", marginBottom: 6 }}>
                        PUBLISH DATE &amp; TIME
                      </label>
                      <input
                        type="datetime-local"
                        value={dateInput}
                        onChange={(e) => setDateInput(e.target.value)}
                        min={toDatetimeLocal(new Date())}
                        style={{
                          width:        "100%",
                          background:   "#26211C",
                          border:       "0.5px solid #332C25",
                          borderRadius: 8,
                          padding:      "8px 12px",
                          fontFamily:   "var(--font-sans)",
                          fontSize:     13,
                          color:        "#F2EDE3",
                          outline:      "none",
                          colorScheme:  "dark",
                        }}
                        onFocus={(e) => ((e.currentTarget as HTMLElement).style.borderColor = "#D4A24C")}
                        onBlur={(e) => ((e.currentTarget as HTMLElement).style.borderColor = "#332C25")}
                      />
                      {dateError && (
                        <p style={{ fontFamily: "var(--font-sans)", fontSize: 11, color: "#C75A3A", marginTop: 6 }}>{dateError}</p>
                      )}
                    </div>

                    <button
                      disabled={isPending}
                      onClick={handleSaveSchedule}
                      style={{
                        padding:      "9px 0",
                        borderRadius: 10,
                        background:   "#D4A24C",
                        color:        "#14110F",
                        fontFamily:   "var(--font-sans)",
                        fontSize:     13,
                        fontWeight:   600,
                        border:       "none",
                        cursor:       isPending ? "wait" : "pointer",
                        opacity:      isPending ? 0.6 : 1,
                      }}
                    >
                      {isPending ? "Saving…" : scheduledAt ? "Update schedule" : "Set schedule"}
                    </button>
                  </div>
                )}
              </Section>
            )}

            {error && (
              <p style={{ fontFamily: "var(--font-sans)", fontSize: 11, color: "#C75A3A", marginTop: 8 }}>
                {error}
              </p>
            )}
          </div>
        )}
      </div>
    </>
  );
}

// ── Section wrapper ────────────────────────────────────────────────────────────

function Section({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div style={{ marginTop: 20 }}>
      <p style={{ fontFamily: "var(--font-mono)", fontSize: 9.5, letterSpacing: "0.18em", textTransform: "uppercase", color: "#5C5648", marginBottom: 10, margin: "0 0 10px" }}>
        {label}
      </p>
      {children}
    </div>
  );
}

function LinkIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round">
      <path d="M5.5 8.5a3.5 3.5 0 005 0l1.5-1.5a3.5 3.5 0 00-5-5L5.5 3.5" />
      <path d="M8.5 5.5a3.5 3.5 0 00-5 0L2 7a3.5 3.5 0 005 5l1.5-1.5" />
    </svg>
  );
}
