"use client";

import { useState } from "react";

type Props = {
  documentId:  string;
  pageCount:   number;
  onCreated?:  () => void;
};

// ── PollCreator ───────────────────────────────────────────────────────────────
// Allows document owners to create a chapter poll embedded at a given page.

export function PollCreator({ documentId, pageCount, onCreated }: Props) {
  const [open,       setOpen]       = useState(false);
  const [question,   setQuestion]   = useState("");
  const [options,    setOptions]    = useState(["", ""]);
  const [afterPage,  setAfterPage]  = useState(0);
  const [saving,     setSaving]     = useState(false);
  const [error,      setError]      = useState<string | null>(null);
  const [success,    setSuccess]    = useState(false);

  function addOption() {
    if (options.length < 6) setOptions((prev) => [...prev, ""]);
  }

  function removeOption(idx: number) {
    if (options.length <= 2) return;
    setOptions((prev) => prev.filter((_, i) => i !== idx));
  }

  function updateOption(idx: number, value: string) {
    setOptions((prev) => prev.map((o, i) => (i === idx ? value : o)));
  }

  async function submit() {
    const trimmedOptions = options.map((o) => o.trim()).filter(Boolean);
    if (!question.trim()) { setError("Question is required"); return; }
    if (trimmedOptions.length < 2) { setError("At least 2 options required"); return; }

    setSaving(true);
    setError(null);

    try {
      const res = await fetch("/api/polls", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ documentId, question: question.trim(), afterPageIndex: afterPage, options: trimmedOptions }),
      });
      const data = await res.json() as { pollId?: string; error?: string };
      if (!res.ok || !data.pollId) throw new Error(data.error ?? "Could not create poll.");
      setSuccess(true);
      setQuestion("");
      setOptions(["", ""]);
      setAfterPage(0);
      onCreated?.();
      setTimeout(() => { setSuccess(false); setOpen(false); }, 1500);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not create poll.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div style={{ marginTop: 16 }}>
      {!open ? (
        <button
          onClick={() => setOpen(true)}
          style={{
            display:       "flex",
            alignItems:    "center",
            gap:           7,
            padding:       "7px 14px",
            borderRadius:  8,
            border:        "1px dashed #332C25",
            background:    "transparent",
            color:         "#5C5648",
            fontFamily:    "var(--font-mono)",
            fontSize:      11,
            letterSpacing: "0.06em",
            cursor:        "pointer",
            transition:    "border-color 0.15s, color 0.15s",
            width:         "100%",
          }}
          onMouseEnter={(e) => {
            (e.currentTarget as HTMLElement).style.borderColor = "rgba(212,162,76,0.35)";
            (e.currentTarget as HTMLElement).style.color = "#C4BBA9";
          }}
          onMouseLeave={(e) => {
            (e.currentTarget as HTMLElement).style.borderColor = "#332C25";
            (e.currentTarget as HTMLElement).style.color = "#5C5648";
          }}
        >
          <PollIcon />
          Add Chapter Poll
        </button>
      ) : (
        <div
          style={{
            background:   "#1C1815",
            border:       "1px solid #332C25",
            borderRadius: 10,
            padding:      "16px",
          }}
        >
          <p
            style={{
              fontFamily:    "var(--font-mono)",
              fontSize:      10.5,
              letterSpacing: "0.08em",
              color:         "#8A8275",
              textTransform: "uppercase",
              marginBottom:  12,
            }}
          >
            New Poll
          </p>

          {/* Question */}
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="What should happen next?"
            maxLength={300}
            style={inputStyle}
            onFocus={(e) => { (e.currentTarget as HTMLElement).style.borderColor = "rgba(212,162,76,0.4)"; }}
            onBlur={(e)  => { (e.currentTarget as HTMLElement).style.borderColor = "#332C25"; }}
          />

          {/* After which page */}
          <div style={{ marginTop: 10 }}>
            <label
              style={{
                fontFamily:    "var(--font-mono)",
                fontSize:      9.5,
                letterSpacing: "0.08em",
                color:         "#5C5648",
                textTransform: "uppercase",
                display:       "block",
                marginBottom:  4,
              }}
            >
              Show after page
            </label>
            <select
              value={afterPage}
              onChange={(e) => setAfterPage(Number(e.target.value))}
              style={{ ...inputStyle, cursor: "pointer" }}
            >
              {Array.from({ length: pageCount }, (_, i) => (
                <option key={i} value={i}>Page {i + 1}</option>
              ))}
            </select>
          </div>

          {/* Options */}
          <div style={{ marginTop: 12 }}>
            <label
              style={{
                fontFamily:    "var(--font-mono)",
                fontSize:      9.5,
                letterSpacing: "0.08em",
                color:         "#5C5648",
                textTransform: "uppercase",
                display:       "block",
                marginBottom:  6,
              }}
            >
              Options
            </label>
            {options.map((opt, i) => (
              <div key={i} style={{ display: "flex", gap: 6, marginBottom: 6 }}>
                <input
                  type="text"
                  value={opt}
                  onChange={(e) => updateOption(i, e.target.value)}
                  placeholder={`Option ${i + 1}`}
                  maxLength={100}
                  style={{ ...inputStyle, flex: 1 }}
                  onFocus={(e) => { (e.currentTarget as HTMLElement).style.borderColor = "rgba(212,162,76,0.4)"; }}
                  onBlur={(e)  => { (e.currentTarget as HTMLElement).style.borderColor = "#332C25"; }}
                />
                {options.length > 2 && (
                  <button
                    onClick={() => removeOption(i)}
                    style={{
                      background: "transparent",
                      border:     "1px solid #332C25",
                      borderRadius: 6,
                      color:      "#5C5648",
                      cursor:     "pointer",
                      width:      32,
                      fontSize:   16,
                      display:    "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      flexShrink: 0,
                    }}
                  >
                    ×
                  </button>
                )}
              </div>
            ))}
            {options.length < 6 && (
              <button
                onClick={addOption}
                style={{
                  background:    "transparent",
                  border:        "1px dashed #332C25",
                  borderRadius:  6,
                  color:         "#5C5648",
                  cursor:        "pointer",
                  width:         "100%",
                  padding:       "5px",
                  fontFamily:    "var(--font-mono)",
                  fontSize:      10,
                  letterSpacing: "0.06em",
                  marginTop:     2,
                }}
              >
                + Add option
              </button>
            )}
          </div>

          {error && (
            <p style={{ fontSize: 11, color: "#C75A3A", marginTop: 8, fontFamily: "var(--font-sans)" }}>
              {error}
            </p>
          )}
          {success && (
            <p style={{ fontSize: 11, color: "#7A9472", marginTop: 8, fontFamily: "var(--font-sans)" }}>
              Poll created ✓
            </p>
          )}

          <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
            <button
              onClick={() => { setOpen(false); setError(null); }}
              style={{
                flex:        1,
                padding:     "7px",
                borderRadius: 7,
                border:      "1px solid #332C25",
                background:  "transparent",
                color:       "#5C5648",
                fontFamily:  "var(--font-mono)",
                fontSize:    11,
                cursor:      "pointer",
              }}
            >
              Cancel
            </button>
            <button
              onClick={() => void submit()}
              disabled={saving}
              style={{
                flex:        2,
                padding:     "7px",
                borderRadius: 7,
                border:      "none",
                background:  saving ? "#2A2520" : "#D4A24C",
                color:       saving ? "#3A342C" : "#14110F",
                fontFamily:  "var(--font-mono)",
                fontSize:    11,
                fontWeight:  600,
                cursor:      saving ? "default" : "pointer",
              }}
            >
              {saving ? "Creating…" : "Create Poll"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Style helpers ─────────────────────────────────────────────────────────────

const inputStyle: React.CSSProperties = {
  width:        "100%",
  background:   "#14110F",
  border:       "1px solid #332C25",
  borderRadius: 7,
  padding:      "7px 10px",
  fontFamily:   "var(--font-sans)",
  fontSize:     13,
  color:        "#F2EDE3",
  outline:      "none",
};

function PollIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none">
      <path d="M4 6h16M4 12h10M4 18h6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}
