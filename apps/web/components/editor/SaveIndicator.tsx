"use client";

import type { SaveStatus } from "@manifest/db/stores/editor";

const labels: Record<SaveStatus, string> = {
  saving: "Saving…",
  saved: "Saved",
  unsaved: "Unsaved",
  offline: "Offline",
  error: "Save failed",
};

export function SaveIndicator({ status }: { status: SaveStatus }) {
  const needsAttention = status === "error" || status === "offline";
  return (
    <span
      role="status"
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
