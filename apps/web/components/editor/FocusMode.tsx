"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { Canvas } from "@/components/editor/canvas/Canvas";
import { useEditorStore } from "@manifest/db/stores/editor";
import type { Database } from "@manifest/db/types";

type TypographyPreset = NonNullable<Database["public"]["Tables"]["documents"]["Row"]["typography_preset"]>;
type Format = Database["public"]["Tables"]["documents"]["Row"]["format"];

const WORD_GOAL = 500;

// ── Helpers ─────────────────────────────────────────────────────────────────

function fmtTimer(secs: number): string {
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function extractWordCount(pages: ReturnType<typeof useEditorStore.getState>["pages"]): number {
  let total = 0;
  for (const page of pages) {
    for (const block of page.content.blocks) {
      if (block.type !== "text") continue;
      try {
        const doc = JSON.parse(block.content ?? "{}") as { content?: { content?: { text?: string }[] }[] };
        const text = (doc.content ?? [])
          .flatMap((node) => node.content ?? [])
          .map((leaf) => leaf.text ?? "")
          .join(" ");
        total += text.split(/\s+/).filter(Boolean).length;
      } catch { /* skip */ }
    }
  }
  return total;
}

// ─────────────────────────────────────────────────────────────────────────────

type Props = {
  documentId:       string;
  format:           Format;
  typographyPreset: TypographyPreset;
  streak:           number;
  onExit:           () => void;
};

export function FocusMode({ documentId, format, typographyPreset, streak, onExit }: Props) {
  const { pages } = useEditorStore();

  // Session timer (seconds since entering focus mode)
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, []);

  // Word count (sample every 2 s to avoid re-rendering every keystroke)
  const [wordCount, setWordCount] = useState(() => extractWordCount(pages));
  const pagesRef = useRef(pages);
  pagesRef.current = pages;
  useEffect(() => {
    const t = setInterval(() => setWordCount(extractWordCount(pagesRef.current)), 2000);
    return () => clearInterval(t);
  }, []);

  const goalPct = Math.min(100, (wordCount / WORD_GOAL) * 100);
  const goalMet = wordCount >= WORD_GOAL;

  // Escape to exit
  const handleExit = useCallback(() => onExit(), [onExit]);
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") handleExit();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [handleExit]);

  return (
    <div
      style={{
        position:  "fixed",
        inset:     0,
        zIndex:    100,
        background: "#0D0B09",
        display:   "flex",
        flexDirection: "column",
        overflow:  "hidden",
      }}
    >
      {/* ── Streak ribbon ──────────────────────────────────────────────────── */}
      <div
        style={{
          flexShrink:    0,
          height:        36,
          display:       "flex",
          alignItems:    "center",
          justifyContent: "space-between",
          padding:       "0 24px",
          background:    "#0D0B09",
          borderBottom:  "1px solid #1C1815",
        }}
      >
        {/* Left: streak + status */}
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          {streak > 0 && (
            <span
              style={{
                fontFamily:    "var(--font-mono)",
                fontSize:      10,
                letterSpacing: "0.12em",
                color:         "#D4A24C",
              }}
            >
              🔥 {streak}-DAY STREAK
            </span>
          )}
          <span
            style={{
              fontFamily:    "var(--font-mono)",
              fontSize:      10,
              letterSpacing: "0.12em",
              color:         "#5C5648",
            }}
          >
            FOCUS ON · NOTIFICATIONS MUTED
          </span>
          <span
            style={{
              fontFamily:    "var(--font-mono)",
              fontSize:      10,
              letterSpacing: "0.12em",
              color:         "#3D352C",
            }}
          >
            ♪ FOREST RAIN
          </span>
        </div>

        {/* Center: session timer */}
        <span
          style={{
            fontFamily:    "var(--font-mono)",
            fontSize:      14,
            fontWeight:    600,
            letterSpacing: "0.08em",
            color:         "#5C5648",
            position:      "absolute",
            left:          "50%",
            transform:     "translateX(-50%)",
          }}
        >
          {fmtTimer(elapsed)}
        </span>

        {/* Right: end session */}
        <button
          onClick={handleExit}
          style={{
            fontFamily:    "var(--font-mono)",
            fontSize:      10,
            letterSpacing: "0.12em",
            textTransform: "uppercase",
            color:         "#5C5648",
            background:    "transparent",
            border:        "1px solid #332C25",
            borderRadius:  6,
            padding:       "3px 12px",
            cursor:        "pointer",
            transition:    "color 0.15s",
          }}
          onMouseEnter={(e) => ((e.currentTarget as HTMLElement).style.color = "#C75A3A")}
          onMouseLeave={(e) => ((e.currentTarget as HTMLElement).style.color = "#5C5648")}
        >
          End session ✕
        </button>
      </div>

      {/* ── Canvas (full-screen) ────────────────────────────────────────────── */}
      <div style={{ flex: 1, overflow: "hidden" }}>
        <Canvas
          format={format}
          typographyPreset={typographyPreset}
          documentId={documentId}
        />
      </div>

      {/* ── Goal bar ───────────────────────────────────────────────────────── */}
      <div
        style={{
          flexShrink:    0,
          height:        40,
          display:       "flex",
          alignItems:    "center",
          padding:       "0 24px",
          gap:           20,
          background:    "#0D0B09",
          borderTop:     "1px solid #1C1815",
        }}
      >
        {/* Word count label */}
        <span
          style={{
            fontFamily:    "var(--font-mono)",
            fontSize:      10,
            letterSpacing: "0.1em",
            color:         goalMet ? "#7A9472" : "#5C5648",
            minWidth:      80,
          }}
        >
          {wordCount} / {WORD_GOAL} w
        </span>

        {/* Progress bar */}
        <div
          style={{
            flex:         1,
            height:       3,
            background:   "#1C1815",
            borderRadius: 99,
            overflow:     "hidden",
          }}
        >
          <div
            style={{
              width:      `${goalPct}%`,
              height:     "100%",
              background: goalMet ? "#7A9472" : "#D4A24C",
              borderRadius: 99,
              transition: "width 0.4s ease, background 0.3s",
            }}
          />
        </div>

        {goalMet && (
          <span
            style={{
              fontFamily:    "var(--font-mono)",
              fontSize:      9,
              letterSpacing: "0.12em",
              color:         "#7A9472",
            }}
          >
            GOAL MET ✓
          </span>
        )}

        {/* Hint */}
        <span
          style={{
            fontFamily:    "var(--font-mono)",
            fontSize:      9,
            letterSpacing: "0.08em",
            color:         "#3D352C",
          }}
        >
          ESC to exit
        </span>
      </div>
    </div>
  );
}
