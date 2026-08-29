"use client";

import React, { useState, useTransition, useRef } from "react";
import {
  createAnthology,
  deleteAnthology,
  setAnthologyState,
  addAnthologyEntry,
  removeAnthologyEntry,
  reorderAnthologyEntries,
  updateAnthology,
  updateEntryNote,
  uploadAnthologyCover,
} from "@/lib/actions/anthology";
import type { Database } from "@manifest/db/types";

type Anthology = Database["public"]["Tables"]["anthologies"]["Row"];
type Doc = {
  id: string; title: string; format: string;
  word_count: number; content_state: string;
};
type Entry = {
  id: string; anthology_id: string; document_id: string;
  position: number; chapter_title: string | null; chapter_note: string | null;
  document: Doc | null;
};

type Props = {
  anthologies: (Anthology & { entries: Entry[] })[];
  ownedDocs:   Doc[];
};

const STATE_LABELS: Record<string, string> = {
  private: "Private", draft: "Draft", public: "Published",
};
const STATE_NEXT: Record<string, "private" | "draft" | "public"> = {
  private: "draft", draft: "public", public: "private",
};
const STATE_COLORS: Record<string, { fg: string; bg: string }> = {
  private: { fg: "#5C5648", bg: "#1C1815" },
  draft:   { fg: "#8A7055", bg: "#2A2520" },
  public:  { fg: "#7A9472", bg: "#1A2E1A" },
};

function formatEtr(w: number) {
  const m = Math.max(1, Math.round(w / 200));
  return `${m} min`;
}

// ─────────────────────────────────────────────────────────────────────────────

export function AnthologyManager({ anthologies: initial, ownedDocs }: Props) {
  const [anthologies, setAnthologies] = useState(initial);
  const [creating, setCreating] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newTagline, setNewTagline] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  // ── Create ────────────────────────────────────────────────────────────────

  function handleCreate() {
    if (!newTitle.trim()) return;
    setError(null);
    startTransition(async () => {
      const result = await createAnthology({ title: newTitle, ...(newTagline ? { tagline: newTagline } : {}) });
      if ("error" in result) { setError(result.error); return; }
      setAnthologies((prev) => [{
        id: result.id, owner_id: "", title: newTitle, tagline: newTagline || null,
        cover_image_url: null, content_state: "private",
        created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
        entries: [],
      }, ...prev]);
      setNewTitle(""); setNewTagline(""); setCreating(false);
      setExpandedId(result.id);
    });
  }

  // ── Delete ────────────────────────────────────────────────────────────────

  function handleDelete(id: string) {
    if (!confirm("Delete this anthology? This cannot be undone.")) return;
    startTransition(async () => {
      const result = await deleteAnthology(id);
      if ("error" in result) { setError(result.error); return; }
      setAnthologies((prev) => prev.filter((a) => a.id !== id));
    });
  }

  // ── State cycle ───────────────────────────────────────────────────────────

  function handleCycleState(anth: Anthology & { entries: Entry[] }) {
    const next = STATE_NEXT[anth.content_state] ?? "private";
    setAnthologies((prev) =>
      prev.map((a) => a.id === anth.id ? { ...a, content_state: next } : a)
    );
    startTransition(async () => {
      const result = await setAnthologyState(anth.id, next);
      if ("error" in result) {
        // Rollback
        setAnthologies((prev) =>
          prev.map((a) => a.id === anth.id ? { ...a, content_state: anth.content_state } : a)
        );
      }
    });
  }

  // ── Title/tagline edit ────────────────────────────────────────────────────

  function handleTitleBlur(anth: Anthology & { entries: Entry[] }, newVal: string) {
    if (newVal === anth.title) return;
    setAnthologies((prev) => prev.map((a) => a.id === anth.id ? { ...a, title: newVal } : a));
    startTransition(async () => {
      await updateAnthology(anth.id, { title: newVal });
    });
  }

  function handleTaglineBlur(anth: Anthology & { entries: Entry[] }, newVal: string) {
    if (newVal === (anth.tagline ?? "")) return;
    setAnthologies((prev) => prev.map((a) => a.id === anth.id ? { ...a, tagline: newVal || null } : a));
    startTransition(async () => {
      await updateAnthology(anth.id, { tagline: newVal || null });
    });
  }

  // ── Add entry ─────────────────────────────────────────────────────────────

  function handleAddEntry(anthId: string, docId: string) {
    const anth = anthologies.find((a) => a.id === anthId);
    if (!anth) return;
    const doc  = ownedDocs.find((d) => d.id === docId);
    if (!doc)  return;
    const pos  = anth.entries.length;
    const tempEntry: Entry = {
      id: `temp-${Date.now()}`, anthology_id: anthId, document_id: docId,
      position: pos, chapter_title: null, chapter_note: null, document: doc,
    };
    setAnthologies((prev) =>
      prev.map((a) => a.id === anthId ? { ...a, entries: [...a.entries, tempEntry] } : a)
    );
    startTransition(async () => {
      await addAnthologyEntry(anthId, docId, pos);
    });
  }

  // ── Remove entry ──────────────────────────────────────────────────────────

  function handleRemoveEntry(anthId: string, docId: string) {
    setAnthologies((prev) =>
      prev.map((a) =>
        a.id === anthId
          ? { ...a, entries: a.entries.filter((e) => e.document_id !== docId) }
          : a
      )
    );
    startTransition(async () => {
      await removeAnthologyEntry(anthId, docId);
    });
  }

  // ── Entry note edit ───────────────────────────────────────────────────────

  function handleUpdateEntryNote(
    anthId:       string,
    docId:        string,
    chapterTitle: string | null,
    chapterNote:  string | null,
  ) {
    setAnthologies((prev) =>
      prev.map((a) =>
        a.id !== anthId ? a :
        {
          ...a,
          entries: a.entries.map((e) =>
            e.document_id !== docId ? e :
            { ...e, chapter_title: chapterTitle, chapter_note: chapterNote }
          ),
        }
      )
    );
    startTransition(async () => {
      await updateEntryNote(anthId, docId, chapterTitle, chapterNote);
    });
  }

  // ── Cover image upload ────────────────────────────────────────────────────

  function handleCoverUpload(anthId: string, url: string) {
    setAnthologies((prev) =>
      prev.map((a) => a.id === anthId ? { ...a, cover_image_url: url } : a)
    );
  }

  // ── Move entry ────────────────────────────────────────────────────────────

  function handleMove(anthId: string, docId: string, dir: "up" | "down") {
    setAnthologies((prev) =>
      prev.map((a) => {
        if (a.id !== anthId) return a;
        const entries = [...a.entries].sort((x, y) => x.position - y.position);
        const idx = entries.findIndex((e) => e.document_id === docId);
        if (idx === -1) return a;
        const swapIdx = dir === "up" ? idx - 1 : idx + 1;
        if (swapIdx < 0 || swapIdx >= entries.length) return a;
        [entries[idx], entries[swapIdx]] = [entries[swapIdx]!, entries[idx]!];
        const reordered = entries.map((e, i) => ({ ...e, position: i }));
        return { ...a, entries: reordered };
      })
    );
    const anth = anthologies.find((a) => a.id === anthId);
    if (!anth) return;
    const sorted = [...anth.entries].sort((x, y) => x.position - y.position);
    const idx = sorted.findIndex((e) => e.document_id === docId);
    const swapIdx = dir === "up" ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= sorted.length) return;
    [sorted[idx], sorted[swapIdx]] = [sorted[swapIdx]!, sorted[idx]!];
    startTransition(async () => {
      await reorderAnthologyEntries(anthId, sorted.map((e) => e.document_id));
    });
  }

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div>
      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 28 }}>
        <div>
          <p style={{ fontFamily: "var(--font-mono)", fontSize: 10, letterSpacing: "0.15em", textTransform: "uppercase", color: "#5C5648", marginBottom: 6 }}>
            Studio
          </p>
          <h1 style={{ fontFamily: "var(--font-display)", fontStyle: "italic", fontSize: 26, fontWeight: 400, color: "#F2EDE3", margin: 0 }}>
            Anthologies
          </h1>
        </div>
        <button
          onClick={() => setCreating(true)}
          style={{
            padding: "8px 18px", borderRadius: 8, border: "none",
            background: "#D4A24C", color: "#14110F",
            fontFamily: "var(--font-mono)", fontSize: 11, fontWeight: 600,
            letterSpacing: "0.06em", cursor: "pointer",
          }}
        >
          + New anthology
        </button>
      </div>

      {/* Create form */}
      {creating && (
        <div style={{ marginBottom: 24, padding: "16px 20px", background: "#1C1815", border: "1px solid #332C25", borderRadius: 10 }}>
          <p style={{ fontFamily: "var(--font-mono)", fontSize: 10, letterSpacing: "0.1em", color: "#5C5648", textTransform: "uppercase", marginBottom: 12 }}>
            New anthology
          </p>
          <input
            autoFocus
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") handleCreate(); if (e.key === "Escape") { setCreating(false); setNewTitle(""); setNewTagline(""); } }}
            placeholder="Title…"
            maxLength={120}
            style={{ ...inputSt, marginBottom: 8 }}
          />
          <input
            value={newTagline}
            onChange={(e) => setNewTagline(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") handleCreate(); if (e.key === "Escape") { setCreating(false); } }}
            placeholder="Tagline (optional)…"
            maxLength={300}
            style={{ ...inputSt, marginBottom: 12 }}
          />
          {error && <p style={{ fontSize: 11, color: "#C75A3A", marginBottom: 8, fontFamily: "var(--font-sans)" }}>{error}</p>}
          <div style={{ display: "flex", gap: 8 }}>
            <button onClick={handleCreate} disabled={!newTitle.trim() || pending} style={{ ...btnSt, background: "#D4A24C", color: "#14110F" }}>
              Create
            </button>
            <button onClick={() => { setCreating(false); setNewTitle(""); setNewTagline(""); }} style={{ ...btnSt, background: "transparent", color: "#5C5648", border: "1px solid #332C25" }}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Anthology list */}
      {anthologies.length === 0 && !creating ? (
        <p style={{ fontFamily: "var(--font-serif)", fontStyle: "italic", fontSize: 15, color: "#3A342C", paddingTop: 40, textAlign: "center" }}>
          No anthologies yet — create one to gather your documents into a reading experience.
        </p>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {anthologies.map((anth) => (
            <AnthologyRow
              key={anth.id}
              anth={anth}
              expanded={expandedId === anth.id}
              ownedDocs={ownedDocs}
              onToggleExpand={() => setExpandedId(expandedId === anth.id ? null : anth.id)}
              onCycleState={() => handleCycleState(anth)}
              onTitleBlur={(v) => handleTitleBlur(anth, v)}
              onTaglineBlur={(v) => handleTaglineBlur(anth, v)}
              onDelete={() => handleDelete(anth.id)}
              onAddEntry={(docId) => handleAddEntry(anth.id, docId)}
              onRemoveEntry={(docId) => handleRemoveEntry(anth.id, docId)}
              onMove={(docId, dir) => handleMove(anth.id, docId, dir)}
              onUpdateNote={(docId, t, n) => handleUpdateEntryNote(anth.id, docId, t, n)}
              onCoverUploaded={(url) => handleCoverUpload(anth.id, url)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

// ── Anthology row sub-component ───────────────────────────────────────────────
// Owns controlled title/tagline state so inputs stay in sync after
// optimistic creates and edits without needing to unmount.

type AnthologyWithEntries = Anthology & { entries: Entry[] };

function AnthologyRow({
  anth, expanded, ownedDocs,
  onToggleExpand, onCycleState, onTitleBlur, onTaglineBlur,
  onDelete, onAddEntry, onRemoveEntry, onMove, onUpdateNote, onCoverUploaded,
}: {
  anth:             AnthologyWithEntries;
  expanded:         boolean;
  ownedDocs:        Doc[];
  onToggleExpand:   () => void;
  onCycleState:     () => void;
  onTitleBlur:      (v: string) => void;
  onTaglineBlur:    (v: string) => void;
  onDelete:         () => void;
  onAddEntry:       (docId: string) => void;
  onRemoveEntry:    (docId: string) => void;
  onMove:           (docId: string, dir: "up" | "down") => void;
  onUpdateNote:     (docId: string, title: string | null, note: string | null) => void;
  onCoverUploaded:  (url: string) => void;
}) {
  // Controlled inputs — seeded from props; local edits stay local until blur
  const [titleVal, setTitleVal]     = useState(anth.title);
  const [taglineVal, setTaglineVal] = useState(anth.tagline ?? "");

  // Per-entry note editing: maps document_id → { open, titleVal, noteVal }
  const [noteEditing, setNoteEditing] = useState<
    Record<string, { open: boolean; titleVal: string; noteVal: string }>
  >({});

  // Cover upload state
  const [coverUploading, setCoverUploading] = useState(false);
  const [coverError, setCoverError]         = useState<string | null>(null);
  const coverInputRef = useRef<HTMLInputElement>(null);

  // Keep in sync when parent pushes a new value (e.g. after server confirm)
  // We only sync when the input is not focused to avoid clobbering in-progress edits
  const titleRef   = React.useRef<HTMLInputElement>(null);
  const taglineRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (document.activeElement !== titleRef.current) setTitleVal(anth.title);
  }, [anth.title]);

  React.useEffect(() => {
    if (document.activeElement !== taglineRef.current) setTaglineVal(anth.tagline ?? "");
  }, [anth.tagline]);

  // ── Note edit helpers ──────────────────────────────────────────────────────

  function openNoteEditor(docId: string, entry: Entry) {
    setNoteEditing((prev) => ({
      ...prev,
      [docId]: {
        open:     true,
        titleVal: entry.chapter_title ?? "",
        noteVal:  entry.chapter_note  ?? "",
      },
    }));
  }

  function closeNoteEditor(docId: string) {
    setNoteEditing((prev) => ({ ...prev, [docId]: { ...prev[docId]!, open: false } }));
  }

  function saveNote(docId: string) {
    const ed = noteEditing[docId];
    if (!ed) return;
    onUpdateNote(docId, ed.titleVal.trim() || null, ed.noteVal.trim() || null);
    closeNoteEditor(docId);
  }

  // ── Cover upload ───────────────────────────────────────────────────────────

  async function handleCoverFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setCoverError(null);
    setCoverUploading(true);
    const fd = new FormData();
    fd.append("file", file);
    const result = await uploadAnthologyCover(fd, anth.id);
    setCoverUploading(false);
    if ("error" in result) {
      setCoverError(result.error);
    } else {
      onCoverUploaded(result.url);
    }
    // Reset input so the same file can be re-selected if needed
    if (coverInputRef.current) coverInputRef.current.value = "";
  }

  const colors        = STATE_COLORS[anth.content_state] ?? STATE_COLORS["private"]!;
  const sortedEntries = [...anth.entries].sort((a, b) => a.position - b.position);
  const addableDocIds = new Set(anth.entries.map((e) => e.document_id));

  return (
    <div style={{ background: "#1C1815", border: "1px solid #332C25", borderRadius: 10, overflow: "hidden" }}>
      {/* Header row */}
      <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "14px 16px" }}>
        {/* State badge */}
        <span
          onClick={onCycleState}
          title="Click to advance state"
          style={{
            fontFamily: "var(--font-mono)", fontSize: 9, letterSpacing: "0.08em",
            textTransform: "uppercase", padding: "2px 7px", borderRadius: 4,
            background: colors.bg, color: colors.fg,
            cursor: "pointer", flexShrink: 0, userSelect: "none",
          }}
        >
          {STATE_LABELS[anth.content_state]}
        </span>

        {/* Title (controlled inline edit) */}
        <input
          ref={titleRef}
          value={titleVal}
          onChange={(e) => setTitleVal(e.currentTarget.value)}
          onBlur={() => {
            const val = titleVal.trim() || anth.title;
            setTitleVal(val); // reset local state if empty
            onTitleBlur(val);
          }}
          maxLength={120}
          style={{
            flex: 1, background: "transparent", border: "none", outline: "none",
            fontFamily: "var(--font-serif)", fontSize: 15, color: "#F2EDE3",
            fontStyle: "italic", cursor: "text", minWidth: 0,
          }}
        />

        <span style={{ fontFamily: "var(--font-mono)", fontSize: 10, color: "#5C5648", flexShrink: 0 }}>
          {sortedEntries.length} {sortedEntries.length === 1 ? "piece" : "pieces"}
        </span>

        {anth.content_state !== "private" && (
          <a
            href={`/anthologies/${anth.id}`}
            style={{ fontFamily: "var(--font-mono)", fontSize: 10, color: "#D4A24C", textDecoration: "none", flexShrink: 0 }}
          >
            View →
          </a>
        )}

        <button
          onClick={onToggleExpand}
          style={{ background: "none", border: "none", color: "#5C5648", cursor: "pointer", fontSize: 14, flexShrink: 0, padding: "0 2px" }}
        >
          {expanded ? "▲" : "▼"}
        </button>

        <button
          onClick={onDelete}
          style={{ background: "none", border: "none", color: "#3A342C", cursor: "pointer", fontSize: 13, flexShrink: 0, padding: "0 2px" }}
          onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.color = "#C75A3A"; }}
          onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.color = "#3A342C"; }}
          title="Delete anthology"
        >
          ✕
        </button>
      </div>

      {/* Expanded panel */}
      {expanded && (
        <div style={{ borderTop: "1px solid #262220", padding: "12px 16px 16px" }}>

          {/* ── Cover image ──────────────────────────────────────────────── */}
          <div style={{ marginBottom: 16, display: "flex", alignItems: "center", gap: 10 }}>
            {/* Thumbnail */}
            <div
              style={{
                width: 52, height: 40, borderRadius: 5,
                background: anth.cover_image_url
                  ? `url(${anth.cover_image_url}) center/cover`
                  : "#14110F",
                border: "1px solid #262220",
                flexShrink: 0,
                overflow: "hidden",
              }}
            />
            <div style={{ flex: 1, minWidth: 0 }}>
              <p style={{ fontFamily: "var(--font-mono)", fontSize: 9.5, color: "#5C5648", margin: "0 0 4px", letterSpacing: "0.06em", textTransform: "uppercase" }}>
                {anth.cover_image_url ? "Cover image" : "No cover"}
              </p>
              {/* Hidden file input */}
              <input
                ref={coverInputRef}
                type="file"
                accept="image/*"
                style={{ display: "none" }}
                onChange={(e) => void handleCoverFile(e)}
              />
              <button
                onClick={() => coverInputRef.current?.click()}
                disabled={coverUploading}
                style={{
                  ...btnSt, background: "transparent",
                  color: coverUploading ? "#5C5648" : "#8A8275",
                  border: "1px solid #332C25",
                  fontSize: 10, padding: "4px 10px",
                  opacity: coverUploading ? 0.7 : 1,
                }}
              >
                {coverUploading ? "Uploading…" : anth.cover_image_url ? "Change cover" : "Upload cover"}
              </button>
              {coverError && (
                <p style={{ fontFamily: "var(--font-sans)", fontSize: 10, color: "#C75A3A", margin: "4px 0 0" }}>
                  {coverError}
                </p>
              )}
            </div>
          </div>

          {/* Tagline (controlled inline edit) */}
          <input
            ref={taglineRef}
            value={taglineVal}
            onChange={(e) => setTaglineVal(e.currentTarget.value)}
            onBlur={() => onTaglineBlur(taglineVal.trim())}
            maxLength={300}
            placeholder="Add a tagline…"
            style={{ ...inputSt, marginBottom: 16, fontStyle: "italic", fontSize: 12 }}
          />

          {/* Entry list */}
          {sortedEntries.length > 0 && (
            <div style={{ marginBottom: 14, display: "flex", flexDirection: "column", gap: 6 }}>
              {sortedEntries.map((entry, idx) => {
                const doc    = entry.document;
                if (!doc) return null;
                const ed     = noteEditing[entry.document_id];
                const isOpen = ed?.open === true;

                return (
                  <div key={entry.document_id}>
                    {/* Main entry row */}
                    <div
                      style={{
                        display: "flex", alignItems: "center", gap: 10,
                        padding: "8px 10px",
                        borderRadius: isOpen ? "6px 6px 0 0" : 6,
                        background: "#14110F", border: "1px solid #262220",
                        borderBottom: isOpen ? "none" : "1px solid #262220",
                      }}
                    >
                      <span style={{ fontFamily: "var(--font-mono)", fontSize: 10, color: "#3A342C", width: 18, textAlign: "right", flexShrink: 0 }}>
                        {idx + 1}
                      </span>

                      <div style={{ display: "flex", flexDirection: "column", gap: 1, flexShrink: 0 }}>
                        <button
                          onClick={() => onMove(entry.document_id, "up")}
                          disabled={idx === 0}
                          style={{ ...arrowBtn, opacity: idx === 0 ? 0.2 : 1 }}
                        >▲</button>
                        <button
                          onClick={() => onMove(entry.document_id, "down")}
                          disabled={idx === sortedEntries.length - 1}
                          style={{ ...arrowBtn, opacity: idx === sortedEntries.length - 1 ? 0.2 : 1 }}
                        >▼</button>
                      </div>

                      <div style={{ flex: 1, minWidth: 0 }}>
                        <p style={{ fontFamily: "var(--font-sans)", fontSize: 12, color: "#C4BBA9", margin: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {entry.chapter_title ?? doc.title}
                        </p>
                        <p style={{ fontFamily: "var(--font-mono)", fontSize: 9.5, color: "#5C5648", margin: 0, letterSpacing: "0.04em" }}>
                          {formatEtr(doc.word_count)} · {doc.content_state}
                          {entry.chapter_note && (
                            <span style={{ color: "#3A342C" }}> · has note</span>
                          )}
                        </p>
                      </div>

                      {/* Edit note toggle */}
                      <button
                        onClick={() => isOpen ? saveNote(entry.document_id) : openNoteEditor(entry.document_id, entry)}
                        style={{ background: "none", border: "none", cursor: "pointer", fontSize: 11, flexShrink: 0, color: isOpen ? "#7A9472" : "#5C5648", padding: "0 2px" }}
                        title={isOpen ? "Save chapter info" : "Edit chapter title & note"}
                      >
                        {isOpen ? "✓" : "✏"}
                      </button>

                      <button
                        onClick={() => onRemoveEntry(entry.document_id)}
                        style={{ background: "none", border: "none", color: "#3A342C", cursor: "pointer", fontSize: 12, flexShrink: 0 }}
                        onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.color = "#C75A3A"; }}
                        onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.color = "#3A342C"; }}
                        title="Remove from anthology"
                      >
                        ✕
                      </button>
                    </div>

                    {/* Inline note editor */}
                    {isOpen && ed && (
                      <div
                        style={{
                          background: "#0F0D0B", border: "1px solid #262220",
                          borderTop: "none", borderRadius: "0 0 6px 6px",
                          padding: "10px 10px 10px 38px",
                          display: "flex", flexDirection: "column", gap: 6,
                        }}
                      >
                        <input
                          autoFocus
                          value={ed.titleVal}
                          onChange={(e) =>
                            setNoteEditing((prev) => ({
                              ...prev,
                              [entry.document_id]: { ...prev[entry.document_id]!, titleVal: e.target.value },
                            }))
                          }
                          onKeyDown={(e) => {
                            if (e.key === "Enter") saveNote(entry.document_id);
                            if (e.key === "Escape") closeNoteEditor(entry.document_id);
                          }}
                          placeholder={`Chapter title (default: ${doc.title})`}
                          maxLength={120}
                          style={{ ...inputSt, fontSize: 11 }}
                        />
                        <textarea
                          value={ed.noteVal}
                          onChange={(e) =>
                            setNoteEditing((prev) => ({
                              ...prev,
                              [entry.document_id]: { ...prev[entry.document_id]!, noteVal: e.target.value },
                            }))
                          }
                          onKeyDown={(e) => {
                            if (e.key === "Escape") closeNoteEditor(entry.document_id);
                          }}
                          placeholder="Chapter note — shown on anthology page and at start of reading…"
                          maxLength={500}
                          rows={2}
                          style={{
                            ...inputSt, fontSize: 11, resize: "vertical",
                            fontFamily: "var(--font-serif)", fontStyle: "italic",
                          }}
                        />
                        <div style={{ display: "flex", gap: 6 }}>
                          <button
                            onClick={() => saveNote(entry.document_id)}
                            style={{ ...btnSt, background: "#D4A24C", color: "#14110F", fontSize: 9.5 }}
                          >
                            Save
                          </button>
                          <button
                            onClick={() => closeNoteEditor(entry.document_id)}
                            style={{ ...btnSt, background: "transparent", color: "#5C5648", border: "1px solid #332C25", fontSize: 9.5 }}
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          <AddDocSelector
            docs={ownedDocs.filter((d) => !addableDocIds.has(d.id))}
            onAdd={onAddEntry}
          />
        </div>
      )}
    </div>
  );
}

// ── Add document selector ─────────────────────────────────────────────────────

function AddDocSelector({ docs, onAdd }: { docs: Doc[]; onAdd: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");

  const filtered = docs.filter((d) =>
    !q || (d.title ?? "").toLowerCase().includes(q.toLowerCase())
  );

  if (!open) return (
    <button
      onClick={() => { if (docs.length > 0) setOpen(true); }}
      disabled={docs.length === 0}
      title={docs.length === 0 ? "All your documents are already in this anthology" : undefined}
      style={{
        ...btnSt, background: "transparent", fontSize: 11,
        color:  docs.length === 0 ? "#3A342C" : "#8A8275",
        border: `1px solid ${docs.length === 0 ? "#262220" : "#332C25"}`,
        cursor: docs.length === 0 ? "default" : "pointer",
      }}
    >
      + Add document{docs.length === 0 ? " (all added)" : ""}
    </button>
  );

  return (
    <div style={{ background: "#14110F", border: "1px solid #332C25", borderRadius: 8, overflow: "hidden" }}>
      <input
        autoFocus
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Escape") setOpen(false); }}
        placeholder="Search your documents…"
        style={{ ...inputSt, borderRadius: 0, borderWidth: "0 0 1px 0", borderColor: "#332C25" }}
      />
      <div style={{ maxHeight: 200, overflowY: "auto" }}>
        {filtered.length === 0 ? (
          <p style={{ padding: "10px 12px", fontFamily: "var(--font-mono)", fontSize: 10, color: "#3A342C" }}>No matches.</p>
        ) : (
          filtered.map((doc) => (
            <button
              key={doc.id}
              onClick={() => { onAdd(doc.id); setOpen(false); setQ(""); }}
              style={{
                display: "block", width: "100%", textAlign: "left",
                padding: "8px 12px", background: "none", border: "none",
                cursor: "pointer", borderBottom: "1px solid #1C1815",
              }}
              onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.background = "#1C1815"; }}
              onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.background = "none"; }}
            >
              <span style={{ fontFamily: "var(--font-sans)", fontSize: 12, color: "#C4BBA9", display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {doc.title ?? "Untitled"}
              </span>
              <span style={{ fontFamily: "var(--font-mono)", fontSize: 9.5, color: "#5C5648", letterSpacing: "0.04em" }}>
                {formatEtr(doc.word_count ?? 0)} · {doc.content_state}
              </span>
            </button>
          ))
        )}
      </div>
      <div style={{ padding: "8px 12px", borderTop: "1px solid #332C25" }}>
        <button onClick={() => setOpen(false)} style={{ ...btnSt, background: "transparent", color: "#5C5648", border: "none", fontSize: 10 }}>
          Cancel
        </button>
      </div>
    </div>
  );
}

// ── Style constants ───────────────────────────────────────────────────────────

const inputSt: React.CSSProperties = {
  display: "block", width: "100%", padding: "7px 10px",
  background: "#26211C", border: "0.5px solid #332C25", borderRadius: 6,
  fontFamily: "var(--font-sans)", fontSize: 13, color: "#F2EDE3", outline: "none",
  boxSizing: "border-box",
};

const btnSt: React.CSSProperties = {
  padding: "6px 14px", borderRadius: 6, border: "none", cursor: "pointer",
  fontFamily: "var(--font-mono)", fontSize: 10.5, fontWeight: 600,
  letterSpacing: "0.06em", transition: "background 0.1s",
};

const arrowBtn: React.CSSProperties = {
  background: "none", border: "none", cursor: "pointer",
  color: "#5C5648", fontSize: 8, padding: 0, lineHeight: 1.2, display: "block",
};
