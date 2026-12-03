"use client";

import { useState, useEffect, useCallback, useRef, useTransition } from "react";
import { ReaderCanvas }    from "@/components/reader/ReaderCanvas";
import { ReaderTopBar }    from "@/components/reader/ReaderToolbar";
import { HighlightPicker } from "@/components/reader/HighlightPicker";
import { CommentsPanel }   from "@/components/reader/CommentsPanel";
import { TopHighlights }   from "@/components/reader/TopHighlights";
import { ChapterPoll, type PollData } from "@/components/reader/ChapterPoll";
import { createHighlight, deleteHighlight, updateHighlightColor } from "@/lib/actions/highlights";
import { saveReaderProgress, toggleBookmark } from "@/lib/actions/bookmarks";
import { readerPaperTones } from "@manifest/config/theme";
import type { ReaderHighlightRow } from "@manifest/db/highlights";
import type { Database } from "@manifest/db/types";
import type { CanvasContent } from "@manifest/types";

type Document = Pick<Database["public"]["Tables"]["documents"]["Row"], "id" | "title" | "content_state" | "typography_preset" | "format">;
type Page = { id: string; content: unknown };
type Highlight = ReaderHighlightRow;
type HighlightColor = Highlight["color"];

// ── Paper tone tokens ──────────────────────────────────────────────────────────
export type PaperTone = keyof typeof readerPaperTones;

export const TONE_CONFIG: Record<PaperTone, {
  bg: string; fg: string; rule: string; label: string; swatch: string;
}> = {
  cream: { ...readerPaperTones.cream, rule: "#D9C9A8", swatch: readerPaperTones.cream.bg },
  sepia: { ...readerPaperTones.sepia, rule: "#C5A472", swatch: readerPaperTones.sepia.bg },
  paper: { ...readerPaperTones.paper, rule: "#B8A88E", swatch: readerPaperTones.paper.bg },
  night: { ...readerPaperTones.night, rule: "#5C5648", swatch: readerPaperTones.night.bg },
  truedark: { ...readerPaperTones.truedark, rule: "#3D352C", swatch: readerPaperTones.truedark.bg },
};

const HIGHLIGHT_SWATCH_COLORS: { color: HighlightColor; hex: string }[] = [
  { color: "yellow", hex: "#D4A24C" },
  { color: "green",  hex: "#7A9472" },
  { color: "pink",   hex: "#C75A3A" },
  { color: "blue",   hex: "#6B4E7C" },
];

const TYPEFACE_LABELS: Record<string, string> = {
  novel:    "SOURCE SERIF",
  journal:  "FRAUNCES",
  magazine: "GEIST",
};

// ── Props ──────────────────────────────────────────────────────────────────────
type Props = {
  document:          Document;
  pages:             Page[];
  isOwner:           boolean;
  draftToken:        string | null;
  userId:            string | null;
  initialHighlights: Highlight[];
  isBookmarked:      boolean;
  firebaseReader?:   boolean;
  initialPage?:      number;
  initialPolls?:     PollData[];
  /** All selected_text values from ALL readers — passed to TopHighlights. */
  allHighlightPassages?: string[];
};

// ── Picker state ───────────────────────────────────────────────────────────────
type Selection = { pageId: string; blockId: string; start: number; end: number; text: string };
type PickerState =
  | ({ mode: "new"; position: { x: number; y: number } } & Selection)
  | { mode: "existing"; highlight: Highlight; position: { x: number; y: number } };

// ─────────────────────────────────────────────────────────────────────────────
export function ReaderShell({
  document: doc,
  pages,
  isOwner,
  draftToken,
  userId,
  initialHighlights,
  isBookmarked: initialBookmarked,
  firebaseReader = false,
  initialPage = 1,
  initialPolls = [],
  allHighlightPassages = [],
}: Props) {
  // ── Spread navigation ────────────────────────────────────────────────────────
  const [spreadIndex, setSpreadIndex] = useState(Math.floor((Math.max(1, initialPage) - 1) / 2));
  const totalPages   = pages.length;
  const totalSpreads = Math.ceil(totalPages / 2);
  const currentSpread   = Math.min(spreadIndex, Math.max(0, totalSpreads - 1));
  const leftPageIndex   = currentSpread * 2;
  const rightPageIndex  = leftPageIndex + 1;
  const leftPage        = pages[leftPageIndex]  ?? null;
  const rightPage       = pages[rightPageIndex] ?? null;

  // ── Comments panel ─────────────────────────────────────────────────────────
  // Declared early so navigate() can close it on page-turn.
  const [commentTarget, setCommentTarget] = useState<{ pageId: string; blockId: string } | null>(null);
  // block_id → count, populated lazily as CommentsPanel loads data per page
  const [commentCounts, setCommentCounts] = useState<Record<string, number>>({});

  // ── Page-turn perspective flip animation ─────────────────────────────────────
  // Phase: "idle" → no transform; "out" → flip away; "in" → flip in
  const [flipAngle, setFlipAngle]           = useState(0);
  const [flipTransition, setFlipTransition] = useState(false);
  const navigatingRef = useRef(false);
  const pendingProgress = useRef(Promise.resolve());

  // navigate receives direction so the flip angle is correct (no stale-closure issue)
  const navigate = useCallback((newIndex: number, dir: "next" | "prev") => {
    if (navigatingRef.current) return;
    navigatingRef.current = true;
    setCommentTarget(null);        // close comments panel when turning the page
    setPickerState(null);          // R1: dismiss highlight picker on page turn
    setActiveHighlightColor(null); // R2: clear pre-selected colour on page turn
    window.getSelection()?.removeAllRanges(); // clear any lingering selection

    const outAngle = dir === "next" ? -90 : 90;
    const inAngle  = dir === "next" ?  90 : -90;

    // Step 1: flip the current spread out
    setFlipTransition(true);
    setFlipAngle(outAngle);

    setTimeout(() => {
      // Step 2: swap content and jump to the incoming angle (no transition)
      setSpreadIndex(newIndex);
      if (firebaseReader && userId) {
        pendingProgress.current = pendingProgress.current
          .then(async () => { await saveReaderProgress(doc.id, newIndex * 2 + 1); })
          .catch(() => undefined);
      }
      setFlipTransition(false);
      setFlipAngle(inAngle);

      // Step 3: double-RAF so the no-transition frame paints before we start the in-flip
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          setFlipTransition(true);
          setFlipAngle(0);
          setTimeout(() => {
            navigatingRef.current = false;
            setFlipTransition(false); // remove transition property when settled
          }, 150);
        });
      });
    }, 150);
  }, [doc.id, firebaseReader, userId]);

  const goNext = useCallback(() => {
    if (currentSpread < totalSpreads - 1) navigate(currentSpread + 1, "next");
  }, [currentSpread, totalSpreads, navigate]);

  const goPrev = useCallback(() => {
    if (currentSpread > 0) navigate(currentSpread - 1, "prev");
  }, [currentSpread, navigate]);

  // ── Reader settings ──────────────────────────────────────────────────────────
  const [tone, setTone]         = useState<PaperTone>("sepia");
  const [fontSize, setFontSize] = useState(18);
  const toneConfig = TONE_CONFIG[tone];

  // ── Chrome auto-hide ─────────────────────────────────────────────────────────
  const [showChrome, setShowChrome] = useState(true);
  const lastMoveRef = useRef(Date.now());

  useEffect(() => {
    function show() {
      setShowChrome(true);
      lastMoveRef.current = Date.now();
    }
    window.addEventListener("mousemove",  show, { passive: true });
    window.addEventListener("touchstart", show, { passive: true });
    return () => {
      window.removeEventListener("mousemove",  show);
      window.removeEventListener("touchstart", show);
    };
  }, []);

  useEffect(() => {
    const t = setTimeout(() => setShowChrome(false), 3500);
    return () => clearTimeout(t);
  }, [showChrome]);

  // ── Keyboard navigation ──────────────────────────────────────────────────────
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
      if (e.key === "ArrowRight" || e.key === "ArrowDown" || e.key === " ") {
        e.preventDefault(); goNext();
      } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
        e.preventDefault(); goPrev();
      } else if (e.key === "Escape") {
        setPickerState(null);
        setCommentTarget(null);
        setActiveHighlightColor(null);
        window.getSelection()?.removeAllRanges();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [goNext, goPrev]);

  // Clamp on page count change
  useEffect(() => {
    if (totalSpreads > 0) setSpreadIndex((s) => Math.min(s, totalSpreads - 1));
  }, [totalSpreads]);

  // ── Progress + ETR ───────────────────────────────────────────────────────────
  const progress = totalSpreads > 1 ? (currentSpread / (totalSpreads - 1)) * 100 : 100;
  // R3/R4: ETR counts only remaining pages (pages from current spread onward)
  const remainingWords = estimateWordCount(pages.slice(leftPageIndex));
  const etr            = Math.max(1, Math.ceil(remainingWords / 200));

  // ── Highlights ───────────────────────────────────────────────────────────────
  const [highlights, setHighlights]         = useState<Highlight[]>(initialHighlights);
  const [pickerState, setPickerState]       = useState<PickerState | null>(null);
  const [activeHighlightColor, setActiveHighlightColor] = useState<HighlightColor | null>(null);
  const [, startTransition]                 = useTransition();

  const savePassage = useCallback(({ pageId, blockId, start, end, text }: Selection, color: HighlightColor) => {
    if (!userId) return;
    const optimisticId = crypto.randomUUID();
    const optimistic: Highlight = {
      id: optimisticId, user_id: userId, document_id: doc.id, page_id: pageId, block_id: blockId,
      start_offset: start, end_offset: end, selected_text: text, color, created_at: new Date().toISOString(),
    };
    setHighlights((previous) => [...previous, optimistic]);
    startTransition(async () => {
      try {
        const result = await createHighlight({
          documentId: doc.id, pageId, ...(firebaseReader && { blockId }),
          startOffset: start, endOffset: end, selectedText: text, color,
        });
        if ("data" in result) {
          setHighlights((previous) => previous.map((highlight) => highlight.id === optimisticId ? result.data : highlight));
          return;
        }
      } catch {
        // A failed save removes the pending highlight.
      }
      setHighlights((previous) => previous.filter((highlight) => highlight.id !== optimisticId));
    });
  }, [doc.id, firebaseReader, userId]);

  const handleTextSelect = useCallback((pageId: string, blockId: string, start: number, end: number, text: string, rect: DOMRect) => {
    if (!userId) return;
    const selection = { pageId, blockId, start, end, text };
    if (activeHighlightColor) {
      window.getSelection()?.removeAllRanges();
      savePassage(selection, activeHighlightColor);
    } else {
      setPickerState({ mode: "new", ...selection, position: { x: rect.left + rect.width / 2, y: rect.top } });
    }
  }, [userId, activeHighlightColor, savePassage]);

  const handleHighlightClick = useCallback((highlight: Highlight, rect: DOMRect) => {
    if (!userId || highlight.user_id !== userId) return;
    setPickerState({ mode: "existing", highlight, position: { x: rect.left + rect.width / 2, y: rect.top } });
  }, [userId]);

  const handlePickerColor = useCallback((color: HighlightColor) => {
    if (!pickerState || !userId) return;
    setPickerState(null);
    if (pickerState.mode === "new") {
      window.getSelection()?.removeAllRanges();
      savePassage(pickerState, color);
      return;
    }
    const { highlight } = pickerState;
    startTransition(async () => {
      const result = await updateHighlightColor(highlight.id, color, firebaseReader ? doc.id : undefined);
      if ("success" in result) {
        setHighlights((previous) => previous.map((item) => item.id === highlight.id ? { ...item, color } : item));
      }
    });
  }, [doc.id, firebaseReader, pickerState, savePassage, userId]);

  const handlePickerDelete = useCallback(() => {
    if (!pickerState || pickerState.mode !== "existing" || !userId) return;
    const { highlight } = pickerState;
    setPickerState(null);
    startTransition(async () => {
      const result = await deleteHighlight(highlight.id, firebaseReader ? doc.id : undefined);
      if ("success" in result) setHighlights((previous) => previous.filter((item) => item.id !== highlight.id));
    });
  }, [doc.id, firebaseReader, pickerState, userId]);

  const dismissPicker = useCallback(() => {
    setPickerState(null);
    window.getSelection()?.removeAllRanges();
  }, []);

  // ── Bookmark ─────────────────────────────────────────────────────────────────
  const [bookmarked, setBookmarked]         = useState(initialBookmarked);
  const [bookmarkPending, setBookmarkPending] = useState(false);

  const handleBookmark = useCallback(async () => {
    if (!userId || bookmarkPending) return;
    setBookmarkPending(true);
    const prev = bookmarked;
    setBookmarked(!prev); // optimistic
    const result = await toggleBookmark(doc.id, firebaseReader ? !prev : undefined).catch(() => ({ error: "Could not save bookmark." }));
    if ("error" in result) {
      setBookmarked(prev); // rollback
    } else {
      setBookmarked(result.bookmarked);
    }
    setBookmarkPending(false);
  }, [userId, bookmarkPending, bookmarked, doc.id, firebaseReader]);

  // ── Comments panel callbacks ─────────────────────────────────────────────────
  const handleCommentClick = useCallback((pageId: string, blockId: string) => {
    setCommentTarget((prev) =>
      prev?.pageId === pageId && prev?.blockId === blockId ? null : { pageId, blockId }
    );
  }, []);

  const handleCountChange = useCallback((blockId: string, count: number) => {
    setCommentCounts((prev) => ({ ...prev, [blockId]: count }));
  }, []);

  // ── Polls ─────────────────────────────────────────────────────────────────────
  const [polls, setPolls] = useState<PollData[]>(initialPolls);

  const handlePollUpdate = useCallback((updated: PollData) => {
    setPolls(prev => prev.map(poll => poll.id === updated.id ? updated : poll));
  }, []);

  const handleVoteChange = useCallback((pollId: string, optionId: string | null) => {
    setPolls((prev) =>
      prev.map((p) => {
        if (p.id !== pollId) return p;
        const prevVoteId = p.myVotedOption;
        return {
          ...p,
          myVotedOption: optionId,
          options: p.options.map((o) => ({
            ...o,
            votes:
              o.id === optionId
                ? o.votes + 1
                : o.id === prevVoteId
                ? Math.max(0, o.votes - 1)
                : o.votes,
          })),
        };
      })
    );
  }, []);

  const typefaceLabel = TYPEFACE_LABELS[doc.typography_preset ?? "novel"] ?? "SOURCE SERIF";

  // ─────────────────────────────────────────────────────────────────────────────
  return (
    <div
      className="h-screen w-screen overflow-hidden relative"
      style={{ userSelect: "none", background: "#14110F" }}
      // Close picker when clicking outside a page area
      onClick={(e) => {
        if (pickerState && !(e.target as HTMLElement).closest("[data-reader-page]")) {
          dismissPicker();
        }
      }}
    >
      {/* ══ Top bar ══════════════════════════════════════════════════════════ */}
      <div
        className="absolute top-0 left-0 right-0 z-30 transition-opacity duration-300"
        style={{ opacity: showChrome ? 1 : 0, pointerEvents: showChrome ? "auto" : "none" }}
      >
        <ReaderTopBar
          doc={doc}
          isOwner={isOwner}
          draftToken={draftToken}
          pageNumber={leftPageIndex + 1}
          totalPages={totalPages}
          bookmarked={bookmarked}
          onBookmark={handleBookmark}
          canBookmark={!!userId}
        />
      </div>

      {/* ══ Two-page spread (perspective flip container) ═════════════════════ */}
      {/* Perspective on the parent so rotateY on the child creates the flip  */}
      <div
        className="reader-spread absolute"
        style={{
          top: 40, left: 60, right: 60, bottom: 100,
          perspective: "1200px",
          perspectiveOrigin: "50% 50%",
        }}
      >
      <div
        style={{
          width:               "100%",
          height:              "100%",
          display:             "grid",
          gridTemplateColumns: rightPage ? "1fr 1fr" : "1fr",
          background:          toneConfig.bg,
          borderRadius:        4,
          boxShadow:           "0 30px 80px rgba(0,0,0,0.55)",
          overflow:            "hidden",
          transform:           `rotateY(${flipAngle}deg)`,
          transition:          flipTransition ? "transform 0.15s ease-in-out" : "none",
          backfaceVisibility:  "hidden",
        }}
      >
        {/* Left page */}
        <div
          data-reader-page
          style={{
            position:    "relative",
            padding:     "48px 56px",
            borderRight: rightPage ? `1px solid ${toneConfig.rule}55` : "none",
            color:       toneConfig.fg,
            overflow:    "hidden",
            userSelect:  "text",
          }}
        >
          {leftPage ? (
            <ReaderCanvas
              page={{
                id:      leftPage.id,
                content: (leftPage.content ?? { blocks: [] }) as CanvasContent,
              }}
              format={doc.format}
              typographyPreset={doc.typography_preset}
              fontSizeOverride={fontSize}
              highlights={highlights}
              dropCap={leftPageIndex === 0}
              commentCounts={commentCounts}
              onTextSelect={handleTextSelect}
              onHighlightClick={handleHighlightClick}
              onCommentClick={!firebaseReader || doc.content_state === "public" ? handleCommentClick : undefined}
            />
          ) : (
            <div className="w-full h-full" />
          )}
          <PageFooter index={leftPageIndex} title={doc.title} tone={toneConfig} />
        </div>

        {/* Right page */}
        {rightPage && (
          <div
            data-reader-page
            style={{
              position:   "relative",
              padding:    "48px 56px",
              color:      toneConfig.fg,
              overflow:   "hidden",
              userSelect: "text",
            }}
          >
            <ReaderCanvas
              page={{
                id:      rightPage.id,
                content: (rightPage.content ?? { blocks: [] }) as CanvasContent,
              }}
              format={doc.format}
              typographyPreset={doc.typography_preset}
              fontSizeOverride={fontSize}
              highlights={highlights}
              dropCap={false}
              commentCounts={commentCounts}
              onTextSelect={handleTextSelect}
              onHighlightClick={handleHighlightClick}
              onCommentClick={!firebaseReader || doc.content_state === "public" ? handleCommentClick : undefined}
            />
            <PageFooter index={rightPageIndex} title={doc.title} tone={toneConfig} right />
          </div>
        )}

        {/* ── Polls + TopHighlights overlay ─────────────────────────────────────
            Rendered inside the spread but as an absolute layer at the bottom so
            they are never clipped by the overflow:hidden on individual page divs.
            The overlay is scrollable so tall polls don't clip either.          */}
        {(() => {
          const spreadPolls = polls.filter(
            (p) => p.after_page_index === leftPageIndex ||
                   (rightPage && p.after_page_index === rightPageIndex)
          );
          const isLastSpread = !rightPage
            ? leftPageIndex  === totalPages - 1
            : rightPageIndex === totalPages - 1;

          if (spreadPolls.length === 0 && !(isLastSpread && allHighlightPassages.length > 0)) {
            return null;
          }

          return (
            <div
              style={{
                position:        "absolute",
                left:            0,
                right:           0,
                bottom:          0,
                maxHeight:       "45%",
                overflowY:       "auto",
                zIndex:          4,
                background:      `${toneConfig.bg}F0`, // 94% opaque — lets page show faintly
                borderTop:       `1px solid ${toneConfig.rule}55`,
                backdropFilter:  "blur(6px)",
                gridColumn:      "1 / -1",
                padding:         "0 0 8px",
              }}
            >
              {spreadPolls.map((p) => (
                <ChapterPoll
                  key={p.id}
                  poll={p}
                  {...(firebaseReader && { documentId: doc.id })}
                  onPollUpdate={handlePollUpdate}
                  tone={toneConfig}
                  userId={userId}
                  onVoteChange={handleVoteChange}
                />
              ))}
              {isLastSpread && allHighlightPassages.length > 0 && (
                <TopHighlights allPassages={allHighlightPassages} tone={toneConfig} />
              )}
            </div>
          );
        })()}
      </div>
      </div> {/* closes perspective wrapper */}

      {/* ══ Invisible page-turn click zones ══════════════════════════════════ */}
      <button
        onClick={goPrev}
        disabled={currentSpread === 0}
        aria-label="Previous spread"
        className="absolute left-0 top-0 h-full w-[10%] z-20"
        style={{
          background: "transparent", border: "none",
          cursor: currentSpread === 0 ? "default" : "w-resize",
        }}
      />
      <button
        onClick={goNext}
        disabled={currentSpread >= totalSpreads - 1}
        aria-label="Next spread"
        className="absolute right-0 top-0 h-full w-[10%] z-20"
        style={{
          background: "transparent", border: "none",
          cursor: currentSpread >= totalSpreads - 1 ? "default" : "e-resize",
        }}
      />

      {/* ══ Bottom control pill ═══════════════════════════════════════════════ */}
      <div
        role="toolbar" aria-label="Reader settings"
        style={{
          position:      "fixed",
          zIndex:        30,
          maxWidth:      "calc(100vw - 32px)",
          overflowX:     "auto",
          transition:    "opacity 0.3s ease",
          bottom:        28,
          left:          "50%",
          transform:     "translateX(-50%)",
          opacity:       showChrome ? 1 : 0,
          pointerEvents: showChrome ? "auto" : "none",
          background:    "rgba(20,17,15,0.90)",
          backdropFilter: "blur(20px)",
          border:        "1px solid #332C25",
          borderRadius:  99,
          padding:       "11px 22px",
          display:       "flex",
          alignItems:    "center",
          gap:           20,
          whiteSpace:    "nowrap",
        }}
      >
        {/* Paper tone swatches */}
        <div style={{ display: "flex", gap: 5, alignItems: "center" }}>
          {(Object.entries(TONE_CONFIG) as [PaperTone, typeof TONE_CONFIG[PaperTone]][]).map(([key, cfg]) => (
            <button
              key={key}
              title={cfg.label}
              onClick={() => setTone(key)}
              style={{
                width:        16,
                height:       16,
                borderRadius: 99,
                background:   cfg.swatch,
                border:       key === tone
                  ? "1.5px solid #D4A24C"
                  : "1px solid rgba(255,255,255,0.14)",
                cursor:       "pointer",
                flexShrink:   0,
                transition:   "border-color 0.15s",
              }}
            />
          ))}
        </div>

        <PillDivider />

        {/* Font size */}
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <button
            onClick={() => setFontSize((s) => Math.max(12, s - 1))}
            style={pillIconBtn}
            aria-label="Decrease font size"
          >
            <AaSmIcon />
          </button>
          <span style={{ fontFamily: "var(--font-mono)", fontSize: 10.5, color: "#F2EDE3", letterSpacing: "0.1em", minWidth: 34, textAlign: "center" }}>
            {fontSize}px
          </span>
          <button
            onClick={() => setFontSize((s) => Math.min(28, s + 1))}
            style={pillIconBtn}
            aria-label="Increase font size"
          >
            <AaLgIcon />
          </button>
        </div>

        <PillDivider />

        {/* Typeface name */}
        <span style={{ fontFamily: "var(--font-mono)", fontSize: 10, color: "#8A8275", letterSpacing: "0.1em" }}>
          {typefaceLabel}
        </span>

        <PillDivider />

        {/* Highlight colour swatches — click to pre-select active colour */}
        <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
          {HIGHLIGHT_SWATCH_COLORS.map(({ color, hex }) => {
            const isActive = activeHighlightColor === color;
            return (
              <button
                key={color}
                title={isActive ? `Active: ${color} (click to deselect)` : `Highlight: ${color}`}
                onClick={() => userId ? setActiveHighlightColor(isActive ? null : color) : undefined}
                style={{
                  width:        isActive ? 16 : 14,
                  height:       isActive ? 16 : 14,
                  borderRadius: 99,
                  background:   hex,
                  border:       isActive ? "2px solid #F2EDE3" : "1px solid transparent",
                  boxShadow:    isActive ? `0 0 0 1px ${hex}` : "none",
                  cursor:       userId ? "pointer" : "default",
                  flexShrink:   0,
                  opacity:      userId ? 1 : 0.35,
                  padding:      0,
                  transition:   "width 0.1s, height 0.1s, border 0.1s",
                }}
              />
            );
          })}
        </div>

        <PillDivider />

        {/* ETR */}
        <span style={{
          display:     "flex",
          alignItems:  "center",
          gap:         6,
          fontFamily:  "var(--font-mono)",
          fontSize:    10,
          color:       "#8A8275",
          letterSpacing: "0.1em",
        }}>
          <ClockIcon />
          {etr} MIN LEFT
        </span>

        <PillDivider />

        {/* Comments close button — only shown when a comment panel is open */}
        {commentTarget && (
          <button
            onClick={() => setCommentTarget(null)}
            title="Close comments"
            style={{
              ...pillIconBtn,
              color: "#D4A24C",
            }}
            aria-label="Close comments"
          >
            <CommentIcon />
          </button>
        )}
      </div>

      {/* ══ Progress bar ══════════════════════════════════════════════════════ */}
      <div
        className="absolute bottom-0 left-0 right-0 z-40"
        style={{ height: 2, background: "#1C1815" }}
      >
        <div
          style={{
            width:      `${progress}%`,
            height:     "100%",
            background: "#D4A24C",
            transition: "width 0.4s ease",
          }}
        />
      </div>

      {/* ══ Highlight picker (floating) ═══════════════════════════════════════ */}
      {pickerState && (
        <HighlightPicker
          position={pickerState.position}
          onPick={handlePickerColor}
          onDelete={pickerState.mode === "existing" ? handlePickerDelete : undefined}
          onDismiss={dismissPicker}
          existingColor={pickerState.mode === "existing" ? pickerState.highlight.color : undefined}
        />
      )}

      {/* ══ Comments panel (slide-in from right) ════════════════════════════ */}
      {commentTarget && (
        <>
          {/* Backdrop */}
          <div
            className="fixed inset-0 z-50"
            onClick={() => setCommentTarget(null)}
          />
          <CommentsPanel
            key={commentTarget.pageId + ":" + commentTarget.blockId}
            documentId={doc.id}
            pageId={commentTarget.pageId}
            blockId={commentTarget.blockId}
            userId={userId}
            onCountChange={handleCountChange}
            onClose={() => setCommentTarget(null)}
          />
        </>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Sub-components
// ─────────────────────────────────────────────────────────────────────────────

function PageFooter({
  index,
  title,
  tone,
  right = false,
}: {
  index: number;
  title: string;
  tone:  typeof TONE_CONFIG[PaperTone];
  right?: boolean;
}) {
  const words = title?.split(" ") ?? [];
  const slug  = right
    ? words.slice(-2).join(" ").toUpperCase()
    : words.slice(0, 2).join(" ").toUpperCase();

  return (
    <div
      className="absolute bottom-5 left-0 right-0 flex justify-between px-14"
      style={{
        fontFamily:    "var(--font-mono)",
        fontSize:      10,
        opacity:       0.4,
        color:         tone.fg,
        letterSpacing: "0.12em",
        pointerEvents: "none",
      }}
    >
      {right ? (
        <>
          <span style={{ fontSize: 9, textTransform: "uppercase" }}>{slug}</span>
          <span>· {index + 1} ·</span>
        </>
      ) : (
        <>
          <span>· {index + 1} ·</span>
          <span style={{ fontSize: 9, textTransform: "uppercase" }}>{slug}</span>
        </>
      )}
    </div>
  );
}

function PillDivider() {
  return <div style={{ width: 1, height: 16, background: "#332C25", flexShrink: 0 }} />;
}

const pillIconBtn: React.CSSProperties = {
  background: "transparent",
  border:     "none",
  cursor:     "pointer",
  color:      "#8A8275",
  display:    "flex",
  alignItems: "center",
  padding:    0,
};

function AaSmIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none">
      <path d="M3 18 7 8l4 10M4.5 14h5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
    </svg>
  );
}
function AaLgIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
      <path d="M3 18 7 8l4 10M4.5 14h5M13 18l4-8 4 8M14 16h6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
    </svg>
  );
}
function ClockIcon() {
  return (
    <svg width="11" height="11" viewBox="0 0 24 24" fill="none">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.5"/>
      <path d="M12 7v5l3 2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
    </svg>
  );
}
function CommentIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none">
      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"
        stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
    </svg>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Utilities
// ─────────────────────────────────────────────────────────────────────────────

function estimateWordCount(pages: Page[]): number {
  return pages.reduce((acc, page) => {
    try {
      const content = page.content as { blocks?: { type: string; content?: string }[] } | null;
      if (!content?.blocks) return acc;
      const text = content.blocks
        .filter((b) => b.type === "text")
        .map((b) => {
          try {
            return extractText(JSON.parse(b.content ?? "{}"));
          } catch { return ""; }
        })
        .join(" ");
      return acc + text.split(/\s+/).filter(Boolean).length;
    } catch { return acc; }
  }, 0);
}

function extractText(node: { text?: string; content?: unknown[] }): string {
  if (node.text) return node.text;
  if (Array.isArray(node.content)) {
    return (node.content as { text?: string; content?: unknown[] }[]).map(extractText).join(" ");
  }
  return "";
}
