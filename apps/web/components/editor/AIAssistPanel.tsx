"use client";

import { useState } from "react";

type Action = {
  id:    string;
  label: string;
  desc:  string;
};

const ACTIONS: Action[] = [
  { id: "improve",  label: "Improve writing",  desc: "Refine clarity, rhythm, and word choice" },
  { id: "continue", label: "Continue story",   desc: "Generate the next paragraph or beat" },
  { id: "grammar",  label: "Fix grammar",      desc: "Correct errors without changing voice" },
  { id: "title",    label: "Suggest titles",   desc: "Three title options based on your text" },
  { id: "shorter",  label: "Make shorter",     desc: "Tighten without losing meaning" },
  { id: "rephrase", label: "Rephrase",         desc: "Rewrite in a fresh way" },
];

type Props = {
  open:        boolean;
  onClose:     () => void;
  blockContent: string; // TipTap JSON string of the currently selected block
  onInsert:    (text: string) => void;
};

function extractPlainText(json: string): string {
  try {
    const doc = JSON.parse(json) as { text?: string; content?: unknown[] };
    return walkNode(doc);
  } catch {
    return json;
  }
}

function walkNode(node: { text?: string; content?: unknown[]; type?: string }): string {
  if (node.text) return node.text;
  if (Array.isArray(node.content)) {
    return (node.content as typeof node[]).map(walkNode).join(node.type === "paragraph" ? "\n\n" : "");
  }
  return "";
}

export function AIAssistPanel({ open, onClose, blockContent, onInsert }: Props) {
  const [loading, setLoading]   = useState(false);
  const [result, setResult]     = useState<string | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [error, setError]       = useState<string | null>(null);

  if (!open) return null;

  async function runAction(action: Action) {
    const text = extractPlainText(blockContent).trim();
    if (!text) {
      setError("Select a text block with content first.");
      return;
    }
    setActiveId(action.id);
    setResult(null);
    setError(null);
    setLoading(true);

    try {
      const res = await fetch("/api/ai-assist", {
        method:  "POST",
        headers: { "content-type": "application/json" },
        body:    JSON.stringify({ action: action.id, content: text }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error((body as { error?: string }).error ?? `HTTP ${res.status}`);
      }
      const data = await res.json() as { text: string };
      setResult(data.text);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setLoading(false);
    }
  }

  function handleInsert() {
    if (!result) return;
    const json = JSON.stringify({
      type: "doc",
      content: result.split("\n\n").filter(Boolean).map((para) => ({
        type: "paragraph",
        content: [{ type: "text", text: para }],
      })),
    });
    onInsert(json);
    setResult(null);
    setActiveId(null);
    onClose();
  }

  return (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 z-40"
        style={{ background: "rgba(0,0,0,0.4)" }}
        onClick={onClose}
      />

      {/* Panel */}
      <div
        className="fixed right-0 top-0 h-full z-50 flex flex-col overflow-hidden"
        style={{
          width:      340,
          background: "#1C1815",
          borderLeft: "1px solid #332C25",
          boxShadow:  "-12px 0 40px rgba(0,0,0,0.5)",
        }}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between px-5 shrink-0"
          style={{
            height:       52,
            borderBottom: "1px solid #332C25",
          }}
        >
          <div className="flex items-center gap-2">
            <SparkleIcon />
            <span style={{ fontFamily: "var(--font-sans)", fontSize: 13, fontWeight: 600, color: "#F2EDE3" }}>
              AI Assist
            </span>
          </div>
          <button
            onClick={onClose}
            style={{ color: "#5C5648", background: "none", border: "none", cursor: "pointer", fontSize: 18, lineHeight: 1, padding: 4 }}
            onMouseEnter={(e) => ((e.currentTarget as HTMLElement).style.color = "#C4BBA9")}
            onMouseLeave={(e) => ((e.currentTarget as HTMLElement).style.color = "#5C5648")}
          >
            ×
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto" style={{ padding: "16px 16px 24px" }}>

          {/* Model label */}
          <p style={{ fontFamily: "var(--font-mono)", fontSize: 9, letterSpacing: "0.18em", color: "#3D352C", textTransform: "uppercase", marginBottom: 14 }}>
            Claude · Select an action
          </p>

          {/* Action grid */}
          <div className="flex flex-col gap-1.5">
            {ACTIONS.map((action) => (
              <button
                key={action.id}
                disabled={loading}
                onClick={() => void runAction(action)}
                style={{
                  textAlign:     "left",
                  padding:       "10px 14px",
                  borderRadius:  10,
                  border:        activeId === action.id
                    ? "0.5px solid rgba(212,162,76,0.5)"
                    : "0.5px solid #332C25",
                  background:    activeId === action.id
                    ? "rgba(212,162,76,0.08)"
                    : "#14110F",
                  cursor:        loading ? "wait" : "pointer",
                  opacity:       loading && activeId !== action.id ? 0.4 : 1,
                  transition:    "background 0.1s, border-color 0.1s, opacity 0.1s",
                }}
                onMouseEnter={(e) => {
                  if (!loading && activeId !== action.id) {
                    (e.currentTarget as HTMLElement).style.background = "#26211C";
                  }
                }}
                onMouseLeave={(e) => {
                  if (activeId !== action.id) {
                    (e.currentTarget as HTMLElement).style.background = "#14110F";
                  }
                }}
              >
                <p style={{ fontFamily: "var(--font-sans)", fontSize: 12.5, fontWeight: 500, color: activeId === action.id ? "#D4A24C" : "#C4BBA9", margin: 0 }}>
                  {action.label}
                </p>
                <p style={{ fontFamily: "var(--font-sans)", fontSize: 11, color: "#5C5648", margin: "2px 0 0", lineHeight: 1.4 }}>
                  {action.desc}
                </p>
              </button>
            ))}
          </div>

          {/* Loading */}
          {loading && (
            <div className="flex items-center gap-2 mt-5">
              <LoadingDots />
              <span style={{ fontFamily: "var(--font-mono)", fontSize: 10, color: "#5C5648", letterSpacing: "0.08em" }}>
                Writing…
              </span>
            </div>
          )}

          {/* Error */}
          {error && (
            <div
              style={{
                marginTop:    16,
                padding:      "10px 14px",
                borderRadius: 10,
                background:   "rgba(199,90,58,0.08)",
                border:       "0.5px solid rgba(199,90,58,0.25)",
              }}
            >
              <p style={{ fontFamily: "var(--font-sans)", fontSize: 12, color: "#C75A3A", margin: 0, lineHeight: 1.4 }}>
                {error}
              </p>
              {error.includes("API key") && (
                <p style={{ fontFamily: "var(--font-mono)", fontSize: 9.5, color: "#5C5648", marginTop: 4, letterSpacing: "0.06em" }}>
                  Set ANTHROPIC_API_KEY in your .env.local
                </p>
              )}
            </div>
          )}

          {/* Result */}
          {result && !loading && (
            <div
              style={{
                marginTop:    20,
                borderRadius: 10,
                border:       "0.5px solid #332C25",
                overflow:     "hidden",
              }}
            >
              <div
                style={{
                  padding:       "12px 14px",
                  background:    "#14110F",
                  maxHeight:     260,
                  overflowY:     "auto",
                }}
              >
                <p
                  style={{
                    fontFamily: "var(--font-serif)",
                    fontSize:   13.5,
                    lineHeight: 1.75,
                    color:      "#E8E0D0",
                    margin:     0,
                    whiteSpace: "pre-wrap",
                  }}
                >
                  {result}
                </p>
              </div>
              <div
                className="flex gap-2"
                style={{ padding: "10px 14px", background: "#1C1815", borderTop: "0.5px solid #332C25" }}
              >
                <button
                  onClick={handleInsert}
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
                    cursor:       "pointer",
                  }}
                >
                  Insert into block
                </button>
                <button
                  onClick={() => { setResult(null); setActiveId(null); }}
                  style={{
                    padding:      "7px 12px",
                    borderRadius: 8,
                    background:   "transparent",
                    border:       "0.5px solid #332C25",
                    color:        "#8A8275",
                    fontFamily:   "var(--font-sans)",
                    fontSize:     12,
                    cursor:       "pointer",
                  }}
                >
                  Discard
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div
          style={{
            padding:       "10px 16px",
            borderTop:     "1px solid #332C25",
            background:    "#14110F",
          }}
        >
          <p style={{ fontFamily: "var(--font-mono)", fontSize: 9, color: "#3D352C", letterSpacing: "0.1em", margin: 0 }}>
            Powered by Claude · Requires ANTHROPIC_API_KEY
          </p>
        </div>
      </div>
    </>
  );
}

function SparkleIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#D4A24C" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 3v6M12 15v6M3 12h6M15 12h6M6 6l3.5 3.5M14.5 14.5 18 18M18 6l-3.5 3.5M9.5 14.5 6 18"/>
    </svg>
  );
}

function LoadingDots() {
  return (
    <span className="flex gap-1">
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          style={{
            display:         "inline-block",
            width:           5,
            height:          5,
            borderRadius:    99,
            background:      "#D4A24C",
            animation:       `pulse 1.4s ease-in-out ${i * 0.2}s infinite`,
            opacity:         0.6,
          }}
        />
      ))}
    </span>
  );
}
