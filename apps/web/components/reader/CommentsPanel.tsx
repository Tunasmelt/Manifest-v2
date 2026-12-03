"use client";

import { useState, useEffect, useRef } from "react";

// ── Types ──────────────────────────────────────────────────────────────────────

export type CommentRow = {
  id:         string;
  block_id:   string;
  body:       string;
  created_at: string;
  user_id:    string | null;
  profiles:   { username: string; display_name: string; avatar_url: string | null } | null;
};

type Props = {
  documentId: string;
  pageId:     string;
  blockId:    string;
  userId:     string | null;
  /** Called when comment count changes so parent can refresh indicators */
  onCountChange?: (blockId: string, count: number) => void;
  onClose: () => void;
};

// ── CommentsPanel ──────────────────────────────────────────────────────────────

export function CommentsPanel({
  documentId,
  pageId,
  blockId,
  userId,
  onCountChange,
  onClose,
}: Props) {
  const [comments, setComments] = useState<CommentRow[]>([]);
  const [loading,  setLoading]  = useState(true);
  const [body,     setBody]     = useState("");
  const [posting,  setPosting]  = useState(false);
  const [error,    setError]    = useState<string | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // Load comments for this page — then filter to block, but also emit counts
  // for every block we see so the parent's margin indicators are accurate.
  useEffect(() => {
    setLoading(true);
    fetch(`/api/comments?documentId=${encodeURIComponent(documentId)}&pageId=${encodeURIComponent(pageId)}`)
      .then((response) => {
        if (!response.ok) throw new Error("Could not load comments.");
        return response.json();
      })
      .then((data: { comments?: CommentRow[] }) => {
        const all = data.comments ?? [];

        // Emit counts for every distinct block_id on this page
        const blockCounts: Record<string, number> = {};
        for (const c of all) {
          blockCounts[c.block_id] = (blockCounts[c.block_id] ?? 0) + 1;
        }
        for (const [bid, count] of Object.entries(blockCounts)) {
          onCountChange?.(bid, count);
        }
        // Also ensure blocks with 0 aren't falsely showing a count
        // (handled by the parent initialising to 0)

        const forBlock = all.filter((c) => c.block_id === blockId);
        setComments(forBlock);
      })
      .catch(() => setError("Could not load comments."))
      .finally(() => setLoading(false));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [documentId, pageId, blockId]);

  async function submit() {
    if (!body.trim() || loading || posting || !userId) return;
    setPosting(true);
    setError(null);

    try {
      const res = await fetch("/api/comments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ documentId, pageId, blockId, body: body.trim() }),
      });
      const data = await res.json() as { comment?: CommentRow; error?: string };
      if (!res.ok || !data.comment) throw new Error(data.error ?? "Could not post comment.");
      const next = [...comments, data.comment];
      setComments(next);
      onCountChange?.(blockId, next.length);
      setBody("");
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not post comment.");
    } finally {
      setPosting(false);
    }
  }

  async function deleteComment(id: string) {
    if (posting) return;
    setPosting(true);
    setError(null);
    try {
      const query = new URLSearchParams({ id, documentId });
      const res = await fetch(`/api/comments?${query}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Could not delete comment.");
      const next = comments.filter((c) => c.id !== id);
      setComments(next);
      onCountChange?.(blockId, next.length);
    } catch {
      setError("Could not delete comment.");
    } finally {
      setPosting(false);
    }
  }

  return (
    <div
      style={{
        position:   "fixed",
        top:        0,
        right:      0,
        bottom:     0,
        width:      340,
        background: "#1A1713",
        borderLeft: "1px solid #332C25",
        zIndex:     60,
        display:    "flex",
        flexDirection: "column",
        boxShadow:  "-12px 0 40px rgba(0,0,0,0.5)",
      }}
      onClick={(e) => e.stopPropagation()}
    >
      {/* Header */}
      <div
        style={{
          display:       "flex",
          alignItems:    "center",
          justifyContent: "space-between",
          padding:       "14px 18px",
          borderBottom:  "1px solid #332C25",
          flexShrink:    0,
        }}
      >
        <span
          style={{
            fontFamily:    "var(--font-mono)",
            fontSize:      10.5,
            letterSpacing: "0.1em",
            color:         "#8A8275",
            textTransform: "uppercase",
          }}
        >
          Comments
        </span>
        <button
          onClick={onClose}
          style={{
            background: "transparent",
            border:     "none",
            color:      "#5C5648",
            fontSize:   18,
            cursor:     "pointer",
            lineHeight: 1,
            padding:    2,
          }}
          aria-label="Close comments"
        >
          ×
        </button>
      </div>

      {/* Comment list */}
      <div style={{ flex: 1, overflowY: "auto", padding: "12px 18px" }}>
        {loading ? (
          <div style={{ textAlign: "center", paddingTop: 40 }}>
            <Spinner />
          </div>
        ) : comments.length === 0 ? (
          <p
            style={{
              fontFamily:  "var(--font-serif)",
              fontStyle:   "italic",
              fontSize:    14,
              color:       "#3A342C",
              textAlign:   "center",
              marginTop:   40,
            }}
          >
            No comments yet.{"\n"}Be the first.
          </p>
        ) : (
          comments.map((c) => (
            <CommentItem
              key={c.id}
              comment={c}
              isMine={c.user_id === userId}
              onDelete={() => void deleteComment(c.id)}
            />
          ))
        )}
      </div>

      {/* Compose area */}
      {userId ? (
        <div
          style={{
            borderTop: "1px solid #332C25",
            padding:   "12px 18px 16px",
            flexShrink: 0,
          }}
        >
          <textarea
            ref={inputRef}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Leave a comment…"
            rows={3}
            maxLength={500}
            style={{
              width:        "100%",
              background:   "#14110F",
              border:       "1px solid #332C25",
              borderRadius: 8,
              padding:      "9px 12px",
              fontFamily:   "var(--font-sans)",
              fontSize:     13,
              color:        "#F2EDE3",
              resize:       "none",
              outline:      "none",
              lineHeight:   1.55,
            }}
            onFocus={(e) => { (e.currentTarget as HTMLElement).style.borderColor = "rgba(212,162,76,0.4)"; }}
            onBlur={(e)  => { (e.currentTarget as HTMLElement).style.borderColor = "#332C25"; }}
            onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void submit(); }}
          />
          {error && (
            <p style={{ fontSize: 11, color: "#C75A3A", marginTop: 4, fontFamily: "var(--font-sans)" }}>
              {error}
            </p>
          )}
          <div
            style={{
              display:        "flex",
              justifyContent: "space-between",
              alignItems:     "center",
              marginTop:      8,
            }}
          >
            <span
              style={{
                fontFamily:    "var(--font-mono)",
                fontSize:      10,
                color:         body.length > 450 ? "#C75A3A" : "#3A342C",
                letterSpacing: "0.06em",
              }}
            >
              {body.length}/500
            </span>
            <button
              onClick={() => void submit()}
              disabled={!body.trim() || loading || posting}
              style={{
                padding:      "5px 16px",
                borderRadius: 8,
                background:   body.trim() && !posting ? "#D4A24C" : "#2A2520",
                color:        body.trim() && !posting ? "#14110F"  : "#3A342C",
                border:       "none",
                fontFamily:   "var(--font-mono)",
                fontSize:     11,
                fontWeight:   600,
                letterSpacing: "0.06em",
                cursor:       body.trim() && !posting ? "pointer" : "default",
                transition:   "background 0.15s, color 0.15s",
              }}
            >
              {posting ? "Posting…" : "Post ⌘↵"}
            </button>
          </div>
        </div>
      ) : (
        <p
          style={{
            borderTop:   "1px solid #332C25",
            padding:     "14px 18px",
            fontFamily:  "var(--font-mono)",
            fontSize:    10.5,
            color:       "#3A342C",
            letterSpacing: "0.06em",
            flexShrink:  0,
          }}
        >
          Sign in to comment
        </p>
      )}
    </div>
  );
}

// ── CommentItem ────────────────────────────────────────────────────────────────

function CommentItem({
  comment,
  isMine,
  onDelete,
}: {
  comment: CommentRow;
  isMine:  boolean;
  onDelete: () => void;
}) {
  const initials = comment.profiles?.display_name
    ? comment.profiles.display_name.slice(0, 2).toUpperCase()
    : "?";

  const relativeTime = formatRelative(comment.created_at);

  return (
    <div
      style={{
        marginBottom: 14,
        padding:      "10px 12px",
        borderRadius: 8,
        background:   "#14110F",
        border:       "1px solid #262220",
      }}
    >
      {/* Author row */}
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
        {comment.profiles?.avatar_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={comment.profiles.avatar_url}
            alt={initials}
            style={{ width: 22, height: 22, borderRadius: 99, objectFit: "cover", flexShrink: 0 }}
          />
        ) : (
          <div
            style={{
              width:           22,
              height:          22,
              borderRadius:    99,
              background:      "#2A2520",
              display:         "flex",
              alignItems:      "center",
              justifyContent:  "center",
              flexShrink:      0,
              fontFamily:      "var(--font-mono)",
              fontSize:        8,
              fontWeight:      600,
              color:           "#5C5648",
              letterSpacing:   "0.05em",
            }}
          >
            {initials}
          </div>
        )}
        <span
          style={{
            fontFamily:    "var(--font-sans)",
            fontSize:      12,
            fontWeight:    600,
            color:         "#C4BBA9",
            flex:          1,
            overflow:      "hidden",
            textOverflow:  "ellipsis",
            whiteSpace:    "nowrap",
          }}
        >
          {comment.profiles?.display_name ?? "Anonymous"}
        </span>
        <span
          style={{
            fontFamily:    "var(--font-mono)",
            fontSize:      9.5,
            color:         "#3A342C",
            letterSpacing: "0.04em",
            flexShrink:    0,
          }}
        >
          {relativeTime}
        </span>
        {isMine && (
          <button
            onClick={onDelete}
            title="Delete comment"
            style={{
              background: "transparent",
              border:     "none",
              color:      "#3A342C",
              cursor:     "pointer",
              fontSize:   14,
              lineHeight: 1,
              padding:    0,
              marginLeft: 4,
              flexShrink: 0,
            }}
            onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.color = "#C75A3A"; }}
            onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.color = "#3A342C"; }}
          >
            ×
          </button>
        )}
      </div>

      {/* Body */}
      <p
        style={{
          fontFamily: "var(--font-sans)",
          fontSize:   13,
          color:      "#C4BBA9",
          lineHeight: 1.55,
          margin:     0,
          wordBreak:  "break-word",
        }}
      >
        {comment.body}
      </p>
    </div>
  );
}

// ── Utilities ─────────────────────────────────────────────────────────────────

function formatRelative(iso: string): string {
  const delta = Date.now() - new Date(iso).getTime();
  const mins  = Math.floor(delta / 60_000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function Spinner() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" fill="none" className="animate-spin" style={{ margin: "0 auto", display: "block" }}>
      <circle cx="9" cy="9" r="6" stroke="#332C25" strokeWidth="2" />
      <path d="M9 3a6 6 0 0 1 6 6" stroke="#D4A24C" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
