"use client";

import { useState } from "react";
import type { Database } from "@manifest/db/types";

type Document = Pick<Database["public"]["Tables"]["documents"]["Row"], "id" | "title" | "content_state">;

type Props = {
  doc:          Document;
  isOwner:      boolean;
  draftToken:   string | null;
  pageNumber:   number;
  totalPages:   number;
  bookmarked:   boolean;
  onBookmark:   () => void;
  canBookmark:  boolean;
};

/**
 * ReaderTopBar — translucent top bar (back arrow · title · action icons).
 * Fade controlled by parent (ReaderShell).
 */
export function ReaderTopBar({
  doc,
  isOwner,
  draftToken,
  bookmarked,
  onBookmark,
  canBookmark,
}: Props) {
  const [copied, setCopied] = useState(false);

  function copyDraftLink() {
    if (!draftToken) return;
    const url = `${window.location.origin}/read/${doc.id}?token=${draftToken}`;
    navigator.clipboard.writeText(url).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  return (
    <div
      className="flex items-center justify-between"
      style={{ padding: "18px 60px", color: "#C4BBA9" }}
    >
      {/* Left: back arrow */}
      <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 120 }}>
        <a
          href={isOwner ? `/editor/${doc.id}` : "/explore"}
          title={isOwner ? "Back to editor" : "Back to explore"}
          style={{ color: "#C4BBA9", display: "flex", alignItems: "center", textDecoration: "none" }}
        >
          <ArrowLeftIcon />
        </a>
        <span style={{ fontFamily: "var(--font-sans)", fontSize: 12.5, color: "#8A8275" }}>
          {isOwner ? "Editor" : "Library"}
        </span>
      </div>

      {/* Centre: document title */}
      <div style={{ flex: 1, display: "flex", justifyContent: "center" }}>
        <span
          style={{
            fontFamily:    "var(--font-serif)",
            fontSize:      13,
            fontStyle:     "italic",
            color:         "#8A8275",
            letterSpacing: "0.01em",
            textAlign:     "center",
            maxWidth:      400,
            overflow:      "hidden",
            textOverflow:  "ellipsis",
            whiteSpace:    "nowrap",
          }}
        >
          {doc.title}
        </span>
      </div>

      {/* Right: bookmark · share · edit */}
      <div style={{ display: "flex", alignItems: "center", gap: 14, minWidth: 120, justifyContent: "flex-end" }}>

        {/* Bookmark — live if logged in */}
        <TopBarIconButton
          title={!canBookmark ? "Sign in to bookmark" : bookmarked ? "Remove bookmark" : "Bookmark"}
          onClick={canBookmark ? onBookmark : undefined}
          active={bookmarked}
        >
          <BookmarkIcon filled={bookmarked} />
        </TopBarIconButton>

        {/* Draft share / external share */}
        {isOwner && draftToken && doc.content_state === "draft" ? (
          <TopBarIconButton
            title={copied ? "Copied!" : "Share draft link"}
            onClick={copyDraftLink}
          >
            {copied ? <CheckIcon /> : <ShareIcon />}
          </TopBarIconButton>
        ) : (
          <TopBarIconButton title="Share" onClick={() => {
            if (navigator.share) {
              navigator.share({ title: doc.title, url: window.location.href }).catch(() => {});
            } else {
              navigator.clipboard.writeText(window.location.href);
            }
          }}>
            <ShareIcon />
          </TopBarIconButton>
        )}

        {/* Edit — owner only */}
        {isOwner && (
          <a
            href={`/editor/${doc.id}`}
            style={{
              fontFamily:     "var(--font-mono)",
              fontSize:       10,
              letterSpacing:  "0.1em",
              textTransform:  "uppercase",
              color:          "#8A8275",
              border:         "0.5px solid #332C25",
              borderRadius:   6,
              padding:        "4px 10px",
              textDecoration: "none",
              transition:     "color 0.15s, border-color 0.15s",
            }}
            onMouseEnter={(e) => {
              (e.currentTarget as HTMLElement).style.color       = "#F2EDE3";
              (e.currentTarget as HTMLElement).style.borderColor = "#5C5648";
            }}
            onMouseLeave={(e) => {
              (e.currentTarget as HTMLElement).style.color       = "#8A8275";
              (e.currentTarget as HTMLElement).style.borderColor = "#332C25";
            }}
          >
            Edit
          </a>
        )}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────

function TopBarIconButton({
  children,
  title,
  onClick,
  active = false,
}: {
  children: React.ReactNode;
  title:    string;
  onClick?: (() => void) | undefined;
  active?:  boolean | undefined;
}) {
  return (
    <button
      title={title}
      onClick={onClick}
      disabled={!onClick}
      style={{
        background:  "transparent",
        border:      "none",
        cursor:      onClick ? "pointer" : "default",
        color:       active ? "#D4A24C" : "#8A8275",
        display:     "flex",
        alignItems:  "center",
        padding:     4,
        borderRadius: 6,
        transition:  "color 0.15s",
      }}
      onMouseEnter={(e) => {
        if (onClick) (e.currentTarget as HTMLElement).style.color = active ? "#F2EDE3" : "#C4BBA9";
      }}
      onMouseLeave={(e) => {
        (e.currentTarget as HTMLElement).style.color = active ? "#D4A24C" : "#8A8275";
      }}
    >
      {children}
    </button>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Icons
// ─────────────────────────────────────────────────────────────────────────────

const S = {
  stroke: "currentColor", strokeWidth: 1.4, fill: "none",
  strokeLinecap: "round" as const, strokeLinejoin: "round" as const,
};

function ArrowLeftIcon() {
  return <svg width="18" height="18" viewBox="0 0 24 24"><path {...S} d="M19 12H5M11 6l-6 6 6 6"/></svg>;
}

function BookmarkIcon({ filled }: { filled: boolean }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24">
      <path
        {...S}
        d="M6 3h12v18l-6-4-6 4V3Z"
        fill={filled ? "currentColor" : "none"}
        strokeWidth={filled ? 0 : 1.4}
      />
    </svg>
  );
}

function ShareIcon() {
  return <svg width="16" height="16" viewBox="0 0 24 24"><path {...S} d="M7 17 17 7M9 7h8v8"/></svg>;
}

function CheckIcon() {
  return <svg width="16" height="16" viewBox="0 0 24 24"><path {...S} d="m4 12 5 5L20 6" strokeWidth={1.8}/></svg>;
}
