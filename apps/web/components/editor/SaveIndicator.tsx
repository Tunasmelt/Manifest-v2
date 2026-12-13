"use client";

import { useEffect, useState } from "react";
import type { SaveStatus } from "@manifest/db/stores/editor";
import { feedback } from "@manifest/config/interaction";

const labels: Record<SaveStatus, string> = {
  saving: "Saving…",
  saved: "Saved",
  unsaved: "Unsaved",
  offline: "Offline",
  error: "Save failed",
  conflict: "Save conflict",
};

/**
 * Quiet by default. "Saved" stays readable briefly, then settles to muted;
 * problems stay gold until resolved. The label crossfades instead of jumping.
 */
export function SaveIndicator({ status }: { status: SaveStatus }) {
  const needsAttention = status === "error" || status === "offline" || status === "conflict";
  const [fresh, setFresh] = useState(false);
  useEffect(() => {
    if (status !== "saved") return;
    setFresh(true);
    const t = setTimeout(() => setFresh(false), feedback.savedHoldMs);
    return () => clearTimeout(t);
  }, [status]);

  const color = needsAttention || status === "saving" ? "#D4A24C" : fresh ? "#C4BBA9" : "#9C9386";
  return (
    <span
      role="status"
      data-state={status}
      title={status === "conflict" ? "A page changed on the server. Recovered edits are kept in this tab." : undefined}
      className="mf-status text-xs shrink-0 select-none"
      style={{ color, fontFamily: "var(--font-mono)", letterSpacing: "0.06em", transition: "color 200ms ease" }}
    >
      <span aria-hidden className="mf-status-dot" />
      <span key={status} className="mf-status-label">{labels[status]}</span>
    </span>
  );
}
