"use client";

import { useState } from "react";

// ── Types ──────────────────────────────────────────────────────────────────────

export type PollData = {
  id:               string;
  question:         string;
  after_page_index: number;
  myVotedOption:    string | null;
  options: {
    id:    string;
    label: string;
    votes: number;
  }[];
};

type PaperTone = { bg: string; fg: string; rule: string };

type Props = {
  poll:   PollData;
  tone:   PaperTone;
  documentId?: string;
  onPollUpdate?: (poll: PollData) => void;
  userId: string | null;
  /** Optimistically update after voting */
  onVoteChange?: (pollId: string, optionId: string | null) => void;
};

// ── ChapterPoll ────────────────────────────────────────────────────────────────

export function ChapterPoll({ poll, tone, userId, documentId, onPollUpdate, onVoteChange }: Props) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);

  const totalVotes = poll.options.reduce((sum, o) => sum + o.votes, 0);
  const hasVoted   = poll.myVotedOption !== null;

  async function vote(optionId: string) {
    if (!userId || pending) return;
    setPending(true);

    setError(false);
    const same = poll.myVotedOption === optionId;
    const suffix = documentId ? "?documentId=" + encodeURIComponent(documentId) : "";

    try {
      const res = await fetch(`/api/polls/${poll.id}/vote${suffix}`, {
        method: same ? "DELETE" : "POST",
        ...(!same && {
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ documentId, optionId }),
        }),
      });
      if (!res.ok) throw new Error("Could not save vote.");
      if (documentId) {
        const { poll: updated } = await res.json() as { poll: PollData };
        onPollUpdate?.(updated);
      } else {
        onVoteChange?.(poll.id, same ? null : optionId);
      }
    } catch {
      setError(true);
    } finally {
      setPending(false);
    }
  }

  return (
    <div
      style={{
        margin:       "32px 0",
        padding:      "20px 24px",
        borderRadius: 10,
        border:       `1px solid ${tone.rule}55`,
        background:   `${tone.rule}18`,
      }}
    >
      {/* Label */}
      <div
        style={{
          display:       "flex",
          alignItems:    "center",
          gap:           6,
          marginBottom:  12,
        }}
      >
        <PollIcon color={tone.fg} />
        <span
          style={{
            fontFamily:    "var(--font-mono)",
            fontSize:      9,
            letterSpacing: "0.14em",
            textTransform: "uppercase",
            color:         tone.fg,
            opacity:       0.4,
          }}
        >
          Reader Poll
        </span>
      </div>

      {/* Question */}
      <p
        style={{
          fontFamily:   "var(--font-display)",
          fontStyle:    "italic",
          fontSize:     16,
          lineHeight:   1.45,
          color:        tone.fg,
          margin:       "0 0 16px",
        }}
      >
        {poll.question}
      </p>

      {error && <p role="alert" style={{ color: tone.fg }}>Could not save your vote. Try again.</p>}

      {/* Options */}
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {poll.options.map((opt) => {
          const isMyVote = poll.myVotedOption === opt.id;
          const pct      = totalVotes > 0 ? Math.round((opt.votes / totalVotes) * 100) : 0;

          return (
            <button
              key={opt.id}
              onClick={() => void vote(opt.id)}
              disabled={!userId || pending}
              aria-pressed={isMyVote}
              style={{
                position:     "relative",
                overflow:     "hidden",
                padding:      "9px 14px",
                borderRadius: 7,
                border:       `1px solid ${isMyVote ? tone.fg + "60" : tone.rule + "55"}`,
                background:   isMyVote ? tone.fg + "12" : "transparent",
                color:        tone.fg,
                cursor:       userId ? "pointer" : "default",
                textAlign:    "left",
                transition:   "border-color 0.15s, background 0.15s",
                opacity:      pending ? 0.6 : 1,
              }}
            >
              {/* Progress fill */}
              {hasVoted && (
                <div
                  style={{
                    position:   "absolute",
                    top:        0,
                    left:       0,
                    bottom:     0,
                    width:      `${pct}%`,
                    background: `${tone.fg}0A`,
                    transition: "width 0.4s ease",
                    pointerEvents: "none",
                  }}
                />
              )}

              <div style={{ position: "relative", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span
                  style={{
                    fontFamily: "var(--font-sans)",
                    fontSize:   13,
                    lineHeight: 1.3,
                    fontWeight: isMyVote ? 600 : 400,
                  }}
                >
                  {isMyVote && <CheckMark color={tone.fg} />}
                  {opt.label}
                </span>
                {hasVoted && (
                  <span
                    style={{
                      fontFamily:    "var(--font-mono)",
                      fontSize:      10,
                      letterSpacing: "0.06em",
                      opacity:       0.5,
                      flexShrink:    0,
                      marginLeft:    12,
                    }}
                  >
                    {pct}%
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>

      {/* Vote count */}
      {totalVotes > 0 && (
        <p
          style={{
            fontFamily:    "var(--font-mono)",
            fontSize:      9.5,
            letterSpacing: "0.08em",
            opacity:       0.35,
            color:         tone.fg,
            margin:        "10px 0 0",
          }}
        >
          {totalVotes} vote{totalVotes === 1 ? "" : "s"}
          {!userId && " · Sign in to vote"}
        </p>
      )}
    </div>
  );
}

// ── Icons ──────────────────────────────────────────────────────────────────────

function PollIcon({ color }: { color: string }) {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none">
      <path d="M4 6h16M4 12h10M4 18h6" stroke={color} strokeWidth="1.5" strokeLinecap="round" opacity="0.4" />
    </svg>
  );
}

function CheckMark({ color }: { color: string }) {
  return (
    <svg
      width="12" height="12" viewBox="0 0 12 12" fill="none"
      style={{ display: "inline", marginRight: 5, verticalAlign: "middle" }}
    >
      <path d="M2 6l3 3 5-5" stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
