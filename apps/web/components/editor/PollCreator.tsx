"use client";

import { useRef, useState, type CSSProperties, type FormEvent } from "react";
import { palette } from "@manifest/config/tokens";

const ui = palette.dark;
type Props = {
  documentId: string;
  pages: { id: string; position: number }[];
  activePageId: string | null;
  onCreated?: () => void;
};

export function PollCreator({ documentId, pages, activePageId, onCreated }: Props) {
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState("");
  const [options, setOptions] = useState(["", ""]);
  const [pageId, setPageId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [anchor, setAnchor] = useState({ top: 52, left: 12 });
  const inFlight = useRef(false);
  const target = pages.find(page => page.id === pageId);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (inFlight.current) return;
    if (!target) { setError("The selected page is no longer available. Choose another page."); return; }
    const labels = options.map(option => option.trim());
    if (!question.trim()) { setError("Question is required."); return; }
    if (labels.length < 2 || labels.length > 6 || labels.some(label => !label || label.length > 100)) {
      setError("Choose two to six options, each with 1–100 characters."); return;
    }
    inFlight.current = true;
    setSaving(true);
    setError(null);
    try {
      const response = await fetch("/api/polls", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ documentId, question: question.trim(), options: labels, afterPageId: target.id, afterPageIndex: target.position }),
      });
      const data = await response.json() as { pollId?: string; error?: string };
      if (!response.ok || typeof data.pollId !== "string" || !data.pollId) throw new Error(data.error ?? "Could not create poll. Try again.");
      setSuccess(true);
      setQuestion("");
      setOptions(["", ""]);
      setOpen(false);
      onCreated?.();
    } catch (failure) {
      setError(failure instanceof SyntaxError ? "Could not create poll. Try again." : failure instanceof Error ? failure.message : "Could not create poll. Try again.");
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  return (
    <div style={{ position: "relative", flexShrink: 0 }}>
      <button type="button" disabled={!activePageId || saving} aria-expanded={open} onClick={event => {
        const rect = event.currentTarget.getBoundingClientRect();
        setAnchor({ top: rect.bottom + 4, left: Math.max(12, Math.min(rect.left, window.innerWidth - 372)) });
        setPageId(activePageId); setError(null); setSuccess(false); setOpen(value => !value);
      }} style={buttonStyle}>Add poll</button>
      {success && <span role="status" style={{ color: ui.success, marginLeft: 8, fontSize: 12 }}>Poll created</span>}
      {open && <form aria-label="Create poll" onSubmit={submit} style={{ position: "fixed", left: anchor.left, top: anchor.top, zIndex: 150, width: "min(360px, calc(100vw - 24px))", maxHeight: `calc(100dvh - ${anchor.top + 12}px)`, overflowY: "auto", boxSizing: "border-box", background: ui.surface, border: `1px solid ${ui.borderStrong}`, borderRadius: 10, padding: 16, boxShadow: "0 12px 32px rgba(0,0,0,.45)", color: ui.text }}>
        <h2 style={{ margin: "0 0 12px", fontSize: 15 }}>New poll</h2>
        <label style={labelStyle}>Question
          <input aria-label="Question" maxLength={300} value={question} disabled={saving} onChange={event => setQuestion(event.target.value)} style={inputStyle} />
        </label>
        <label style={labelStyle}>Show after page
          <select aria-label="Show after page" value={pageId ?? ""} disabled={saving} onChange={event => setPageId(event.target.value)} style={inputStyle}>
            {!target && <option value={pageId ?? ""} disabled>Page unavailable</option>}
            {pages.map(page => <option key={page.id} value={page.id}>Page {page.position + 1}</option>)}
          </select>
        </label>
        {options.map((option, index) => <div key={index} style={{ display: "flex", gap: 8, alignItems: "end" }}>
          <label style={{ ...labelStyle, flex: 1 }}>Option {index + 1}
            <input aria-label={`Option ${index + 1}`} maxLength={100} disabled={saving} value={option} onChange={event => setOptions(values => values.map((value, item) => item === index ? event.target.value : value))} style={inputStyle} />
          </label>
          {options.length > 2 && <button type="button" aria-label={`Remove option ${index + 1}`} disabled={saving} onClick={() => setOptions(values => values.filter((_, item) => item !== index))} style={buttonStyle}>×</button>}
        </div>)}
        {options.length < 6 && <button type="button" disabled={saving} onClick={() => setOptions(values => [...values, ""])} style={buttonStyle}>Add option</button>}
        {(error || !target) && <p role="alert" style={{ color: ui.danger, fontSize: 13 }}>{error ?? "The selected page is no longer available. Choose another page."}</p>}
        <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
          <button type="button" disabled={saving} onClick={() => setOpen(false)} style={buttonStyle}>Cancel</button>
          <button type="submit" disabled={saving || !target} style={{ ...buttonStyle, background: ui.accent, color: ui.onAccent }}>{saving ? "Creating…" : "Create poll"}</button>
        </div>
      </form>}
    </div>
  );
}

const buttonStyle: CSSProperties = { minHeight: 44, padding: "0 12px", borderRadius: 6, border: `1px solid ${ui.borderStrong}`, color: ui.text, background: ui.surface, fontFamily: "var(--font-sans)", fontSize: 12, cursor: "pointer" };
const labelStyle: CSSProperties = { display: "block", marginBottom: 12, fontFamily: "var(--font-sans)", fontSize: 12, color: ui.textSecondary };
const inputStyle: CSSProperties = { display: "block", width: "100%", boxSizing: "border-box", minHeight: 44, marginTop: 4, borderRadius: 6, border: `1px solid ${ui.borderStrong}`, background: ui.bg, color: ui.text, padding: "8px 10px", fontSize: 14 };
