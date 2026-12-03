"use client";

import type { SaveStatus } from "@manifest/db/stores/editor";

const labels: Record<SaveStatus, string> = {
  saving: "Saving…",
  saved: "Saved",
  unsaved: "Unsaved",
  offline: "Offline",
  error: "Save failed",
  conflict: "Save conflict",
};

export function SaveIndicator({ status }: { status: SaveStatus }) {
  const needsAttention = status === "error" || status === "offline" || status === "conflict";
  return (
    <span
      role="status"
      title={status === "conflict" ? "A page changed on the server. Recovered edits are kept in this tab." : undefined}
      className={`text-xs shrink-0 select-none ${status === "saving" ? "animate-pulse" : ""}`}
      style={{
        color: needsAttention || status === "saving" ? "#D4A24C" : "#8A8275",
        fontFamily: "var(--font-mono)",
        letterSpacing: "0.06em",
      }}
    >
      {labels[status]}
    </span>
  );
}
