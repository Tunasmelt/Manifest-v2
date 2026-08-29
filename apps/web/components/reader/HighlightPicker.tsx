"use client";

import { useEffect, useRef } from "react";
import type { Database } from "@manifest/db/types";

type HighlightColor = Database["public"]["Tables"]["highlights"]["Row"]["color"];

// Design-token colors for each DB highlight_color variant
export const HIGHLIGHT_COLOR_MAP: Record<HighlightColor, string> = {
  yellow: "#D4A24C", // gold
  green:  "#7A9472", // sage
  pink:   "#C75A3A", // ember
  blue:   "#6B4E7C", // plum
};

// The visible order of swatches in the picker (matches bottom pill)
const SWATCH_ORDER: HighlightColor[] = ["yellow", "green", "pink", "blue"];

type Props = {
  /** Viewport position of the selection's bounding rect */
  position: { x: number; y: number };
  onPick:    (color: HighlightColor) => void;
  onDelete?: (() => void) | undefined;
  onDismiss: () => void;
  /** When set, show delete option (editing an existing highlight) */
  existingColor?: HighlightColor | undefined;
};

/**
 * FloatingHighlightPicker
 * Appears above a text selection with 4 colour dots + optional delete.
 * Automatically closes when the user clicks outside.
 */
export function HighlightPicker({
  position,
  onPick,
  onDelete,
  onDismiss,
  existingColor,
}: Props) {
  const ref = useRef<HTMLDivElement>(null);

  // Close on outside click
  useEffect(() => {
    function handlePointerDown(e: PointerEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        onDismiss();
      }
    }
    document.addEventListener("pointerdown", handlePointerDown, { capture: true });
    return () => document.removeEventListener("pointerdown", handlePointerDown, { capture: true });
  }, [onDismiss]);

  // Keep picker inside viewport
  const pickerWidth = onDelete ? 184 : 148;
  const vpWidth = typeof window !== "undefined" ? window.innerWidth : 1024;
  const safeX = Math.min(
    Math.max(pickerWidth / 2 + 8, position.x),
    vpWidth - pickerWidth / 2 - 8
  );
  const safeY = Math.max(56, position.y - 52);

  return (
    <div
      ref={ref}
      role="toolbar"
      aria-label="Highlight colour picker"
      style={{
        position:    "fixed",
        left:        safeX,
        top:         safeY,
        transform:   "translateX(-50%)",
        zIndex:      200,
        background:  "rgba(20,17,15,0.96)",
        border:      "1px solid #332C25",
        borderRadius: 99,
        padding:     "8px 14px",
        display:     "flex",
        alignItems:  "center",
        gap:         10,
        boxShadow:   "0 12px 32px rgba(0,0,0,0.55), 0 2px 6px rgba(0,0,0,0.3)",
        backdropFilter: "blur(16px)",
        // Enter animation
        animation:   "picker-in 120ms ease both",
      }}
    >
      {SWATCH_ORDER.map((color) => (
        <button
          key={color}
          title={`Highlight ${color}`}
          onClick={() => onPick(color)}
          style={{
            width:        20,
            height:       20,
            borderRadius: 99,
            background:   HIGHLIGHT_COLOR_MAP[color],
            border:       existingColor === color
              ? "2px solid #F2EDE3"
              : "1.5px solid transparent",
            cursor:       "pointer",
            flexShrink:   0,
            transition:   "transform 0.12s ease, border-color 0.12s ease",
          }}
          onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.transform = "scale(1.2)"; }}
          onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.transform = "scale(1)"; }}
        />
      ))}

      {onDelete && (
        <>
          <div style={{ width: 1, height: 14, background: "#332C25", flexShrink: 0 }} />
          <button
            title="Remove highlight"
            onClick={onDelete}
            style={{
              background:  "transparent",
              border:      "none",
              cursor:      "pointer",
              color:       "#5C5648",
              display:     "flex",
              alignItems:  "center",
              padding:     2,
              borderRadius: 4,
              transition:  "color 0.12s",
            }}
            onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.color = "#C75A3A"; }}
            onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.color = "#5C5648"; }}
          >
            <TrashIcon />
          </button>
        </>
      )}
    </div>
  );
}

function TrashIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none">
      <path
        d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"
        stroke="currentColor" strokeWidth="1.5"
        strokeLinecap="round" strokeLinejoin="round"
      />
    </svg>
  );
}
