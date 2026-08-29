"use client";

type Status = "saved" | "saving" | "unsaved";

export function SaveIndicator({ status }: { status: Status }) {
  if (status === "saving") {
    return (
      <span
        className="flex items-center gap-1.5 text-xs shrink-0 select-none animate-pulse"
        style={{ color: "#D4A24C", fontFamily: "var(--font-mono)", letterSpacing: "0.06em" }}
      >
        <span style={{ width: 5, height: 5, borderRadius: 99, background: "#D4A24C", display: "inline-block" }} />
        Saving…
      </span>
    );
  }

  if (status === "unsaved") {
    return (
      <span
        className="text-xs shrink-0 select-none"
        style={{ color: "#5C5648", fontFamily: "var(--font-mono)", letterSpacing: "0.06em" }}
      >
        Unsaved
      </span>
    );
  }

  // saved — subtle, stays out of the way
  return (
    <span
      className="text-xs shrink-0 select-none"
      style={{ color: "#5C5648", fontFamily: "var(--font-mono)", letterSpacing: "0.06em" }}
    >
      Saved
    </span>
  );
}
