"use client";

import { useEffect, useState, type ReactNode } from "react";
import { countWords } from "@manifest/core";
import { palette } from "@manifest/config/tokens";
import { useEditorStore, type SaveStatus } from "@manifest/db/stores/editor";
import { SaveIndicator } from "./SaveIndicator";

const WORD_GOAL = 500;
const ui = palette.dark;
type Props = { active: boolean; onExit(): void; children: ReactNode; saveStatus: SaveStatus };

// The frame and child slot stay mounted in both modes: editing and autosave continue.
export function FocusMode({ active, onExit, children, saveStatus }: Props) {
  const pages = useEditorStore(state => state.pages);
  const [elapsed, setElapsed] = useState(0);
  const wordCount = countWords(pages.flatMap(page => page.content.blocks));
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => setElapsed(value => value + 1), 1000);
    return () => clearInterval(timer);
  }, [active]);
  function exit() { setElapsed(0); onExit(); }
  useEffect(() => {
    if (!active) return;
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setElapsed(0);
      onExit();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, onExit]);
  const timer = `${String(Math.floor(elapsed / 60)).padStart(2, "0")}:${String(elapsed % 60).padStart(2, "0")}`;
  return (
    <div role={active ? "region" : undefined} aria-label={active ? "Focus mode" : undefined}
      style={{ display: "flex", flexDirection: "column", height: "100dvh", overflow: "hidden", background: ui.bg,
        ...(active && { position: "fixed", inset: 0, zIndex: 100 }) }}>
      <div style={{ display: active ? "flex" : "none", alignItems: "center", gap: 20, flexWrap: "wrap", padding: "4px 20px", minHeight: 48, flexShrink: 0, borderBottom: `1px solid ${ui.border}`, color: ui.textSecondary, fontFamily: "var(--font-mono)", fontSize: 12 }}>
        <span>FOCUS MODE</span>
        <span aria-label="Session time">{timer}</span>
        <SaveIndicator status={saveStatus} />
        <button onClick={exit} style={{ marginLeft: "auto", minHeight: 44, padding: "0 14px", border: `1px solid ${ui.borderStrong}`, borderRadius: 6, color: ui.text, background: ui.surface, cursor: "pointer" }}>End session</button>
      </div>
      <div style={{ display: "flex", flex: 1, minHeight: 0, overflow: "hidden" }}>{children}</div>
      <div style={{ display: active ? "flex" : "none", alignItems: "center", gap: 20, minHeight: 40, padding: "0 20px", flexShrink: 0, borderTop: `1px solid ${ui.border}`, color: ui.textSecondary, fontFamily: "var(--font-mono)", fontSize: 12 }}>
        <span>{wordCount} / {WORD_GOAL} words</span>
        <div role="progressbar" aria-label="Session word goal" aria-valuemin={0} aria-valuemax={WORD_GOAL} aria-valuenow={Math.min(wordCount, WORD_GOAL)} style={{ flex: 1, height: 3, background: ui.border }}>
          <div style={{ height: "100%", width: `${Math.min(100, wordCount / WORD_GOAL * 100)}%`, background: ui.accent }} />
        </div>
        <span>ESC to exit</span>
      </div>
    </div>
  );
}
