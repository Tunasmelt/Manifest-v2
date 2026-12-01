"use client";

import { useState, useTransition } from "react";
import { schedulePublish, cancelScheduledPublish } from "@/lib/actions/publish";

type Props = {
  documentId: string;
  scheduledAt: string | null; // ISO string or null
  contentState: "private" | "draft" | "public";
  /** Called with new ISO timestamp after a schedule is set. */
  onScheduled?: (iso: string) => void;
  /** Called after a schedule is cancelled. */
  onCancelled?: () => void;
};

export function SchedulePublishButton({
  documentId,
  scheduledAt: initialScheduledAt,
  contentState,
  onScheduled,
  onCancelled,
}: Props) {
  const [open, setOpen] = useState(false);
  const [scheduledAt, setScheduledAt] = useState<string | null>(initialScheduledAt);
  const [inputValue, setInputValue] = useState<string>(() => {
    if (initialScheduledAt) return toDatetimeLocalFromISO(initialScheduledAt);
    const d = new Date();
    d.setDate(d.getDate() + 7);
    return toDatetimeLocalNow(d);
  });
  const [error, setError] = useState<string | null>(null);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  // Only show for private/draft states
  if (contentState === "public") return null;

  function handleSchedule() {
    setError(null);
    const date = new Date(inputValue);
    if (isNaN(date.getTime()) || date <= new Date()) {
      setError("Please pick a future date and time.");
      return;
    }
    startTransition(async () => {
      const isoString = date.toISOString();
      const res = await schedulePublish(documentId, isoString);
      if ("error" in res) {
        setError(res.error);
      } else {
        const scheduled = res.publication.scheduledPublishAt;
        setScheduledAt(scheduled);
        if (scheduled) onScheduled?.(scheduled);
        setOpen(false);
      }
    });
  }

  function handleCancel() {
    setCancelError(null);
    startTransition(async () => {
      const res = await cancelScheduledPublish(documentId);
      if ("error" in res) {
        setCancelError(res.error);
      } else {
        setScheduledAt(null);
        onCancelled?.();
      }
    });
  }

  return (
    <div className="relative">
      {scheduledAt ? (
        /* Scheduled badge */
        <div className="flex flex-col items-end gap-1">
          <div className="flex items-center gap-2">
            <span
              className="flex items-center gap-1.5 px-2.5 py-1"
              style={{
                fontFamily:   "var(--font-mono)",
                fontSize:     10.5,
                letterSpacing: "0.04em",
                color:        "#D4A24C",
                background:   "rgba(212,162,76,0.12)",
                border:       "0.5px solid rgba(212,162,76,0.3)",
                borderRadius: 99,
              }}
            >
              <ClockIcon />
              {formatScheduled(scheduledAt)}
            </span>
            <button
              onClick={handleCancel}
              disabled={isPending}
              style={{
                fontFamily: "var(--font-mono)",
                fontSize:   10,
                color:      "#5C5648",
                background: "none",
                border:     "none",
                cursor:     isPending ? "wait" : "pointer",
                opacity:    isPending ? 0.5 : 1,
                letterSpacing: "0.06em",
              }}
              onMouseEnter={(e) => ((e.currentTarget as HTMLElement).style.color = "#C75A3A")}
              onMouseLeave={(e) => ((e.currentTarget as HTMLElement).style.color = "#5C5648")}
              title="Cancel scheduled publish"
            >
              {isPending ? "Cancelling…" : "Cancel"}
            </button>
          </div>
          {cancelError && (
            <p style={{ fontFamily: "var(--font-sans)", fontSize: 10, color: "#C75A3A" }}>
              {cancelError}
            </p>
          )}
        </div>
      ) : (
        /* Schedule button */
        <button
          onClick={() => setOpen((v) => !v)}
          style={{
            display:      "flex",
            alignItems:   "center",
            gap:          5,
            padding:      "4px 10px",
            borderRadius: 8,
            fontFamily:   "var(--font-mono)",
            fontSize:     10,
            letterSpacing: "0.08em",
            color:        "#5C5648",
            background:   "transparent",
            border:       "0.5px solid #332C25",
            cursor:       "pointer",
            transition:   "color 0.1s, background 0.1s",
          }}
          onMouseEnter={(e) => {
            (e.currentTarget as HTMLElement).style.background = "#26211C";
            (e.currentTarget as HTMLElement).style.color = "#C4BBA9";
          }}
          onMouseLeave={(e) => {
            (e.currentTarget as HTMLElement).style.background = "transparent";
            (e.currentTarget as HTMLElement).style.color = "#5C5648";
          }}
        >
          <ClockIcon />
          Schedule
        </button>
      )}

      {/* Picker popover */}
      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div
            className="absolute right-0 top-full mt-1.5 z-50 w-72"
            style={{
              background:   "#1C1815",
              border:       "1px solid #332C25",
              borderRadius: 12,
              boxShadow:    "0 12px 32px rgba(0,0,0,0.6)",
              padding:      16,
            }}
          >
            <p style={{ fontFamily: "var(--font-mono)", fontSize: 9.5, letterSpacing: "0.18em", textTransform: "uppercase", color: "#5C5648", marginBottom: 10 }}>
              Schedule publish
            </p>

            <input
              type="datetime-local"
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              min={toDatetimeLocalNow(new Date())}
              style={{
                width:        "100%",
                background:   "#26211C",
                border:       "0.5px solid #332C25",
                borderRadius: 8,
                padding:      "7px 10px",
                fontFamily:   "var(--font-sans)",
                fontSize:     13,
                color:        "#F2EDE3",
                outline:      "none",
                marginBottom: 4,
                colorScheme:  "dark",
              }}
              onFocus={(e) => ((e.currentTarget as HTMLElement).style.borderColor = "#D4A24C")}
              onBlur={(e) => ((e.currentTarget as HTMLElement).style.borderColor = "#332C25")}
            />

            {error && (
              <p style={{ fontFamily: "var(--font-sans)", fontSize: 11, color: "#C75A3A", marginBottom: 8 }}>
                {error}
              </p>
            )}

            <div className="flex gap-2" style={{ marginTop: 10 }}>
              <button
                onClick={handleSchedule}
                disabled={isPending}
                style={{
                  flex:         1,
                  padding:      "7px 0",
                  borderRadius: 8,
                  background:   "#D4A24C",
                  color:        "#14110F",
                  fontFamily:   "var(--font-sans)",
                  fontSize:     12,
                  fontWeight:   600,
                  border:       "none",
                  cursor:       isPending ? "wait" : "pointer",
                  opacity:      isPending ? 0.6 : 1,
                  transition:   "opacity 0.1s",
                }}
              >
                {isPending ? "Saving…" : "Schedule"}
              </button>
              <button
                onClick={() => setOpen(false)}
                style={{
                  padding:      "7px 14px",
                  borderRadius: 8,
                  background:   "transparent",
                  border:       "0.5px solid #332C25",
                  color:        "#8A8275",
                  fontFamily:   "var(--font-sans)",
                  fontSize:     12,
                  cursor:       "pointer",
                  transition:   "background 0.1s, color 0.1s",
                }}
                onMouseEnter={(e) => {
                  (e.currentTarget as HTMLElement).style.background = "#26211C";
                  (e.currentTarget as HTMLElement).style.color = "#C4BBA9";
                }}
                onMouseLeave={(e) => {
                  (e.currentTarget as HTMLElement).style.background = "transparent";
                  (e.currentTarget as HTMLElement).style.color = "#8A8275";
                }}
              >
                Cancel
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

/**
 * Converts a Date to the "YYYY-MM-DDTHH:MM" format required by
 * <input type="datetime-local"> using **local** time, not UTC.
 * This prevents the min-attribute from blocking valid future local times
 * for users not in UTC.
 */
function toDatetimeLocalNow(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` +
    `T${pad(d.getHours())}:${pad(d.getMinutes())}`
  );
}

/**
 * Converts an ISO timestamp stored in the DB (UTC) back to a datetime-local
 * string. We parse it as a Date first so that local-time display is correct.
 */
function toDatetimeLocalFromISO(iso: string): string {
  return toDatetimeLocalNow(new Date(iso));
}

function formatScheduled(iso: string): string {
  try {
    return new Intl.DateTimeFormat(undefined, {
      month:  "short",
      day:    "numeric",
      hour:   "numeric",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function ClockIcon() {
  return (
    <svg width="11" height="11" viewBox="0 0 12 12" fill="none" style={{ flexShrink: 0 }}>
      <circle cx="6" cy="6" r="5" stroke="currentColor" strokeWidth="1.2"/>
      <path d="M6 3.5V6l2 1.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round"/>
    </svg>
  );
}
