import { useState, useEffect, useCallback, useRef } from "react";
import {
  View,
  Text,
  TextInput,
  Pressable,
  FlatList,
  ActivityIndicator,
  ScrollView,
  Dimensions,
  StatusBar,
  Platform,
  Alert,
} from "react-native";
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  Easing,
} from "react-native-reanimated";
import { useLocalSearchParams, useRouter } from "expo-router";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { mobileNeonEditor, mobileNeonInteract, mobileNeonRead } from "@/lib/neon-editor";
import type { Poll } from "@manifest/db/interactions";
import { CommentsSheet } from "@/components/reader/CommentsSheet";
import { readerHighlightRow, type ReaderHighlightRow } from "@manifest/db/highlights";
import { elevation, fonts, motion, palette, paperTones, radius, readerHighlights, typeScale } from "@manifest/config/tokens";
import { Button } from "@manifest/ui";
import { readerBlockText } from "@manifest/types";
import { useAuth } from "@/lib/auth-context";
import { readOnlyFlowPage } from "@/lib/flow-page";


type Document = { title: string; ownerId: string; isPublic: boolean };
type Page = { id: string; content: unknown };
type HighlightRow = ReaderHighlightRow;
type HighlightColor = HighlightRow["color"];

// ── Paper tones ──────────────────────────────────────────────────────────────

// Paper tones from the tokens; `fg` keeps the reader's existing name for body text.
const TONES = {
  cream:    { ...paperTones.cream, fg: paperTones.cream.text },
  sepia:    { ...paperTones.sepia, fg: paperTones.sepia.text },
  paper:    { ...paperTones.paper, fg: paperTones.paper.text },
  night:    { ...paperTones.night, fg: paperTones.night.text },
  truedark: { ...paperTones.truedark, fg: paperTones.truedark.text },
};
const READER_BODY = typeScale.novel.body;
const READER_LINE = READER_BODY.lineHeight / READER_BODY.fontSize; // 1.75
type ToneKey = keyof typeof TONES;

const TONE_KEYS = Object.keys(TONES) as ToneKey[];

// ── Highlight colors ─────────────────────────────────────────────────────────

const HIGHLIGHT_COLORS: { id: HighlightColor; bg: string; label: string }[] = [
  { id: "yellow", bg: readerHighlights.yellow.bg, label: "Yellow" },
  { id: "green",  bg: readerHighlights.green.bg, label: "Green" },
  { id: "blue",   bg: readerHighlights.blue.bg, label: "Blue" },
  { id: "pink",   bg: readerHighlights.pink.bg, label: "Pink" },
];

// ── Plain text extraction from TipTap JSON ───────────────────────────────────

function extractPlainText(json: string): string {
  try {
    const doc = JSON.parse(json) as { type: string; content?: unknown[] };
    return walkNode(doc);
  } catch {
    return json;
  }
}

function walkNode(node: { type?: string; text?: string; content?: unknown[] }): string {
  if (node.text) return node.text;
  if (Array.isArray(node.content)) {
    return node.content
      .map((c) => walkNode(c as typeof node))
      .join(node.type === "paragraph" ? "\n\n" : "");
  }
  return "";
}

// ── ETR calculation ──────────────────────────────────────────────────────────

function estimateMinutes(pages: Page[]): number {
  const words = pages.reduce((acc, page) => {
    try {
      const flowPage = readOnlyFlowPage(page.content);
      if (flowPage) return acc + flowPage.paragraphs.join(" ").split(/\s+/).filter(Boolean).length;
      const content = page.content as { blocks?: { type: string; content?: string }[] } | null;
      if (!content?.blocks) return acc;
      const text = content.blocks
        .filter((b) => b.type === "text")
        .map((b) => { try { return extractPlainText(b.content ?? "{}"); } catch { return ""; } })
        .join(" ");
      return acc + text.split(/\s+/).filter(Boolean).length;
    } catch { return acc; }
  }, 0);
  return Math.max(1, Math.ceil(words / 200));
}

// ── Segmented text renderer ───────────────────────────────────────────────────
// Splits fullText into plain + highlighted segments based on char offsets.

type Segment = { text: string; highlight: HighlightColor | null };

function buildSegments(text: string, highlights: HighlightRow[]): Segment[] {
  if (!highlights.length) return [{ text, highlight: null }];

  // Sort by start offset; resolve overlaps greedily
  const sorted = [...highlights].sort((a, b) => a.start_offset - b.start_offset);
  const segments: Segment[] = [];
  let cursor = 0;

  for (const h of sorted) {
    const start = Math.max(0, Math.min(h.start_offset, text.length));
    const end   = Math.max(0, Math.min(h.end_offset,   text.length));
    if (start < cursor || end <= start) continue; // skip if overlapping previous

    if (cursor < start) {
      segments.push({ text: text.slice(cursor, start), highlight: null });
    }
    segments.push({ text: text.slice(start, end), highlight: h.color });
    cursor = end;
  }

  if (cursor < text.length) {
    segments.push({ text: text.slice(cursor), highlight: null });
  }

  return segments.filter((s) => s.text.length > 0);
}

// ─────────────────────────────────────────────────────────────────────────────
// Screen
// ─────────────────────────────────────────────────────────────────────────────

export default function MobileReaderScreen() {
  const { id, token } = useLocalSearchParams<{ id: string; token?: string }>();
  const { user, loading: authLoading } = useAuth();
  const router         = useRouter();
  const insets         = useSafeAreaInsets();
  const { width: SCREEN_W } = Dimensions.get("window");

  const [doc, setDoc]           = useState<Document | null>(null);
  const [pages, setPages]       = useState<Page[]>([]);
  const [loading, setLoading]   = useState(true);
  const [error, setError]       = useState<string | null>(null);
  const [initialIndex, setInitialIndex] = useState(0);
  const [bookmarked, setBookmarked] = useState(false);
  const [bookmarkPending, setBookmarkPending] = useState(false);
  const pendingProgress = useRef(Promise.resolve());
  const [highlights, setHighlights] = useState<HighlightRow[]>([]);
  const [polls, setPolls] = useState<Poll[]>([]);
  const [pollError, setPollError] = useState(false);
  const [pendingPoll, setPendingPoll] = useState<string | null>(null);
  const [commentTarget, setCommentTarget] = useState<{ pageId: string; blockId: string } | null>(null);

  const [currentPage, setCurrentPage] = useState(0);
  const [tone, setTone]               = useState<ToneKey>("sepia");
  const [fontSize, setFontSize]       = useState(17);
  const [showChrome, setShowChrome]   = useState(true);

  const chromeTimer  = useRef<ReturnType<typeof setTimeout> | null>(null);
  const canSave = !!user && token === undefined;

  const toneConfig = TONES[tone];
  const totalPages = pages.length;
  const etr        = estimateMinutes(pages);
  const progress   = totalPages > 1 ? currentPage / (totalPages - 1) : Number(totalPages === 1);

  // ── Chrome auto-hide ───────────────────────────────────────────────────────
  const showChromeTemporarily = useCallback(() => {
    setShowChrome(true);
    if (chromeTimer.current) clearTimeout(chromeTimer.current);
    chromeTimer.current = setTimeout(() => setShowChrome(false), motion.duration.readerIdle);
  }, []);

  useEffect(() => { showChromeTemporarily(); }, [showChromeTemporarily]);

  const chromeOpacity = useSharedValue(1);
  useEffect(() => {
    chromeOpacity.value = withTiming(showChrome ? 1 : 0, { duration: motion.duration.readerChrome, easing: Easing.bezier(...motion.easing.standard) });
  }, [showChrome, chromeOpacity]);

  const animatedChromeStyle = useAnimatedStyle(() => ({ opacity: chromeOpacity.value }));

  useEffect(() => {
    if (!id || authLoading) return;
    let active = true;
    const readerId = id;
    const userId = user?.id;

    async function fetchData() {
      setLoading(true);
      setError(null);
      setDoc(null);
      setPages([]);
      setHighlights([]);
      setPolls([]);
      setPollError(false);
      setCommentTarget(null);
      setCurrentPage(0);
      setInitialIndex(0);
      setBookmarked(false);

      // FEAT-008 (ADR-008): the document and pages load from the Neon editor.
      try {
        const { document, pages: documentPages } = await mobileNeonRead(readerId, token);
        if (!active) return;
        setDoc({ title: document.title, ownerId: document.ownerId, isPublic: document.contentState === "public" });
        setPages(documentPages);
        // FEAT-009 ISS-1: reader state comes from the Neon editor; a failure leaves it empty and keeps the pages.
        if (userId && token === undefined) {
          try {
            const state = await mobileNeonEditor({ kind: "readerState", documentId: readerId });
            if (active) {
              const index = Math.max(0, (state.pageNumber ?? 1) - 1);
              setInitialIndex(index);
              setCurrentPage(index);
              setBookmarked(state.bookmarked);
              setHighlights(state.highlights.map(readerHighlightRow));
            }
          } catch {
            // Keep reading without saved highlights, bookmark or position.
          }
        }
      } catch {
        if (active) setError("This document is unavailable.");
      } finally {
        if (active) setLoading(false);
      }
    }

    void fetchData();
    return () => { active = false; };
  }, [id, token, user?.id, authLoading]);

  useEffect(() => {
    if (!id || !doc?.isPublic || token !== undefined) return;
    let active = true;
    mobileNeonInteract({ kind: "polls", documentId: id })
      .then(result => { if (active) setPolls(result); })
      .catch(() => { if (active) setPollError(true); });
    return () => { active = false; };
  }, [id, doc, token, user?.id]);

  async function vote(poll: Poll, optionId: string) {
    if (!canSave || !id || pendingPoll) return;
    setPendingPoll(poll.id);
    try {
      const updated = await mobileNeonInteract({
        kind: "vote", documentId: id, pollId: poll.id, optionId: optionId === poll.myVotedOption ? null : optionId,
      });
      setPolls(current => current.map(item => item.id === updated.id ? updated : item));
    } catch {
      Alert.alert("Could not save your vote.");
    } finally {
      setPendingPoll(null);
    }
  }

  function pageChanged(index: number) {
    const pageNumber = Math.min(Math.max(1, index + 1), pages.length);
    if (!pageNumber || pageNumber === currentPage + 1) return;
    setCurrentPage(pageNumber - 1);
    if (!canSave || !id) return;
    pendingProgress.current = pendingProgress.current
      .then(async () => { await mobileNeonEditor({ kind: "progress", documentId: id, pageNumber }); })
      .catch(() => undefined);
  }

  async function toggleBookmark() {
    if (!canSave || !id || bookmarkPending) return;
    setBookmarkPending(true);
    try {
      const result = await mobileNeonEditor({ kind: "bookmark", documentId: id, bookmarked: !bookmarked });
      setBookmarked(result.bookmarked);
    } catch {
      Alert.alert("Could not update the bookmark.");
    } finally {
      setBookmarkPending(false);
    }
  }

  async function saveHighlight(
    pageId: string, blockId: string | undefined, start: number, end: number, selectedText: string, color: HighlightColor,
  ) {
    if (!canSave || !id || blockId === undefined) return;
    try {
      const highlight = await mobileNeonEditor({
        kind: "highlight", documentId: id, pageId, blockId, startOffset: start, endOffset: end, quote: selectedText, color,
      });
      setHighlights(previous => [...previous, readerHighlightRow(highlight)]);
    } catch {
      Alert.alert("Could not save the highlight.");
    }
  }

  async function deleteHighlight(highlightId: string) {
    if (!canSave || !id) return;
    try {
      await mobileNeonEditor({ kind: "removeHighlight", documentId: id, highlightId });
      setHighlights((previous) => previous.filter((highlight) => highlight.id !== highlightId));
    } catch {
      Alert.alert("Could not remove the highlight.");
    }
  }

  // ── Render states ──────────────────────────────────────────────────────────
  if (loading) {
    return (
      <View className="flex-1 items-center justify-center" style={{ backgroundColor: toneConfig.bg }}>
        <ActivityIndicator color={toneConfig.accent} size="large" accessibilityLabel="Loading document" />
      </View>
    );
  }

  if (error || !doc) {
    return (
      <SafeAreaView className="flex-1 items-center justify-center gap-5 bg-canvas p-6">
        <Text className="text-center font-display text-[22px] leading-[28px] text-content">
          {error ?? "Document not found."}
        </Text>
        <Button label="Go back" onPress={() => router.back()} />
      </SafeAreaView>
    );
  }

  const dark = tone === "night" || tone === "truedark";
  const chromeBg = dark ? "rgba(20,17,15,0.94)" : "rgba(248,241,224,0.96)";
  const chromeLine = dark ? palette.dark.border : toneConfig.rule;

  return (
    <View className="flex-1" style={{ backgroundColor: toneConfig.bg }}>
      <StatusBar barStyle={dark ? "light-content" : "dark-content"} backgroundColor={toneConfig.bg} />

      {/* ══ Top bar: back, centred italic title, page count, bookmark ═══════ */}
      <Animated.View
        pointerEvents={showChrome ? "auto" : "none"}
        style={[animatedChromeStyle, {
          position: "absolute", top: 0, left: 0, right: 0, zIndex: 30,
          paddingTop: insets.top + 4, paddingBottom: 4, paddingHorizontal: 8,
          flexDirection: "row", alignItems: "center",
          backgroundColor: chromeBg,
          borderBottomWidth: 1, borderBottomColor: chromeLine,
        }]}
      >
        <Pressable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Close reader"
          className="min-h-touch min-w-touch items-center justify-center">
          <Text style={{ color: toneConfig.text, fontSize: 22 }}>←</Text>
        </Pressable>
        <Text numberOfLines={1} className="flex-1 text-center font-display-italic text-[16px]" style={{ color: toneConfig.text }}>
          {doc.title}
        </Text>
        {doc.isPublic && token === undefined && <Pressable accessibilityRole="button" accessibilityLabel="View author"
          onPress={() => router.push({ pathname: "/author/[key]", params: { key: doc.ownerId, by: "id" } })}
          className="min-h-touch min-w-touch items-center justify-center">
          <Text style={{ color: toneConfig.accent, fontFamily: fonts.sansMedium, fontSize: 11 }}>Author</Text>
        </Pressable>}
        <Text className="min-w-[44px] text-right font-mono text-[11px]" style={{ color: toneConfig.textMuted }}>
          {totalPages ? currentPage + 1 : 0}/{totalPages}
        </Text>
        {canSave ? (
          <Pressable accessibilityRole="button" accessibilityLabel={bookmarked ? "Remove bookmark" : "Bookmark"}
            accessibilityState={{ selected: bookmarked, disabled: bookmarkPending }}
            disabled={bookmarkPending} onPress={() => void toggleBookmark()}
            className="min-h-touch min-w-touch items-center justify-center">
            <Text style={{ color: toneConfig.accent, fontSize: 20 }}>{bookmarked ? "★" : "☆"}</Text>
          </Pressable>
        ) : <View className="w-2" />}
      </Animated.View>

      {/* ══ Pages ═════════════════════════════════════════════════════════ */}
      <FlatList
        initialScrollIndex={initialIndex}
        data={pages}
        keyExtractor={(item) => item.id}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={16}
        onMomentumScrollEnd={(e) => {
          const idx = Math.round(e.nativeEvent.contentOffset.x / SCREEN_W);
          pageChanged(idx);
        }}
        onScrollBeginDrag={showChromeTemporarily}
        renderItem={({ item: page, index }) => (
          <PageView
            page={page}
            toneConfig={toneConfig}
            fontSize={fontSize}
            screenWidth={SCREEN_W}
            insets={insets}
            onTap={showChromeTemporarily}
            highlights={highlights.filter((h) => h.page_id === page.id)}
            onHighlight={(blockId, start, end, text, color) => void saveHighlight(page.id, blockId, start, end, text, color)}
            onDeleteHighlight={deleteHighlight}
            onComment={doc.isPublic && token === undefined ? blockId => setCommentTarget({ pageId: page.id, blockId }) : undefined}
            polls={polls.filter(poll => poll.afterPageIndex === index)}
            pollError={pollError && index === currentPage}
            onVote={canSave && !pendingPoll ? vote : undefined}
            isAuthenticated={canSave}
            pageNumber={index + 1}
            title={doc.title}
          />
        )}
        getItemLayout={(_, index) => ({ length: SCREEN_W, offset: SCREEN_W * index, index })}
        contentContainerStyle={{ backgroundColor: toneConfig.bg }}
      />

      {commentTarget && id && (
        <CommentsSheet
          key={commentTarget.pageId + ":" + commentTarget.blockId}
          visible documentId={id} pageId={commentTarget.pageId} blockId={commentTarget.blockId}
          onClose={() => setCommentTarget(null)}
        />
      )}

      {/* ══ Bottom floating pill: paper tones, size, read time ══════════════ */}
      <Animated.View
        pointerEvents={showChrome ? "box-none" : "none"}
        style={[animatedChromeStyle, {
          position: "absolute", bottom: insets.bottom + 14, left: 16, right: 16, zIndex: 30,
          flexDirection: "row", alignItems: "center", justifyContent: "space-between",
          paddingHorizontal: 8, minHeight: 56,
          backgroundColor: palette.dark.surfaceRaised,
          borderRadius: radius.pill, borderWidth: 1, borderColor: palette.dark.borderStrong,
          shadowColor: elevation.high.shadowColor, shadowOpacity: elevation.high.shadowOpacity,
          shadowRadius: elevation.high.shadowRadius, shadowOffset: { width: 0, height: elevation.high.shadowOffsetY },
          elevation: elevation.high.elevation,
        }]}
      >
        <View className="flex-row items-center" accessibilityRole="radiogroup" accessibilityLabel="Paper tone">
          {TONE_KEYS.map((key) => (
            <Pressable
              key={key}
              accessibilityRole="radio"
              accessibilityLabel={TONES[key].label}
              accessibilityState={{ checked: key === tone }}
              onPress={() => { setTone(key); showChromeTemporarily(); }}
              className="h-11 w-9 items-center justify-center"
            >
              <View
                style={{
                  width: 22, height: 22, borderRadius: 11,
                  backgroundColor: TONES[key].bg,
                  borderWidth: key === tone ? 2 : 1,
                  borderColor: key === tone ? palette.dark.accent : palette.dark.borderStrong,
                }}
              />
            </Pressable>
          ))}
        </View>

        <View className="flex-row items-center">
          <Pressable onPress={() => { setFontSize((s) => Math.max(12, s - 1)); showChromeTemporarily(); }}
            accessibilityRole="button" accessibilityLabel="Smaller text" className="h-11 w-10 items-center justify-center">
            <Text className="font-display text-[14px] text-content-2">A</Text>
          </Pressable>
          <Text className="min-w-[24px] text-center font-mono text-[12px] text-content">{fontSize}</Text>
          <Pressable onPress={() => { setFontSize((s) => Math.min(28, s + 1)); showChromeTemporarily(); }}
            accessibilityRole="button" accessibilityLabel="Larger text" className="h-11 w-10 items-center justify-center">
            <Text className="font-display text-[20px] text-content-2">A</Text>
          </Pressable>
        </View>

        <Text className="pr-3 font-mono text-[11px] text-content-muted">◷ {etr}m</Text>
      </Animated.View>

      {/* 2 px gold progress strip at the bottom edge (DESIGN.md FEAT-009) */}
      <View pointerEvents="none" className="absolute bottom-0 left-0 right-0 h-[2px]" style={{ backgroundColor: chromeLine }}>
        <View className="h-full bg-gold" style={{ width: `${progress * 100}%` }} />
      </View>
    </View>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Single page view with highlight support
// ─────────────────────────────────────────────────────────────────────────────

function PageView({
  page,
  toneConfig,
  fontSize,
  screenWidth,
  insets,
  onTap,
  highlights,
  onHighlight,
  onDeleteHighlight,
  onComment,
  polls,
  pollError,
  onVote,
  isAuthenticated,
  pageNumber,
  title,
}: {
  page:              Page;
  toneConfig:        typeof TONES[ToneKey];
  fontSize:          number;
  screenWidth:       number;
  insets:            { top: number; bottom: number };
  onTap:             () => void;
  highlights:        HighlightRow[];
  onHighlight:       (blockId: string | undefined, start: number, end: number, text: string, color: HighlightColor) => void;
  onDeleteHighlight: (id: string) => void;
  onComment: ((blockId: string) => void) | undefined;
  polls: Poll[];
  pollError: boolean;
  onVote: ((poll: Poll, optionId: string) => void) | undefined;
  isAuthenticated:   boolean;
  pageNumber:        number;
  title:             string;
}) {
  const content    = page.content as { blocks?: { type: string; content?: string; id: string }[] } | null;
  const textBlocks = content?.blocks?.filter((b) => b.type === "text") ?? [];

  // FEAT-048: flow pages show their paragraphs; highlights anchor to blocks, so they are off on flow pages.
  const flowPage = readOnlyFlowPage(page.content);
  let fullText = flowPage ? flowPage.paragraphs.join("\n\n") : "";
  const ranges: { blockId: string; start: number; end: number }[] = [];
  for (const block of flowPage ? [] : textBlocks) {
    if (ranges.length > 0) fullText += "\n\n";
    const start = fullText.length;
    fullText += readerBlockText(block.content ?? "");
    ranges.push({ blockId: block.id, start, end: fullText.length });
  }
  const visibleHighlights = highlights.flatMap((highlight) => {
    const range = ranges.find(({ blockId }) => highlight.block_id === blockId);
    if (!range || highlight.unanchored || range.start + highlight.end_offset > range.end) return [];
    return [{
      ...highlight, start_offset: range.start + highlight.start_offset, end_offset: range.start + highlight.end_offset,
    }];
  });
  const segments = buildSegments(fullText, visibleHighlights);

  // Track selection state
  const [selection, setSelection] = useState<{ start: number; end: number } | null>(null);
  const [showPicker, setShowPicker] = useState(false);
  const [tappedHighlight, setTappedHighlight] = useState<HighlightRow | null>(null);
  const selectionInput = useRef<TextInput>(null);

  function focusSelection() {
    // Focus on touch-down so the first Android long press can select a word.
    if (Platform.OS === "android") selectionInput.current?.focus();
    onTap();
  }

  function handleSelectionChange(e: { nativeEvent: { selection: { start: number; end: number } } }) {
    const { start, end } = e.nativeEvent.selection;
    if (start !== end && isAuthenticated && !flowPage) {
      setSelection({ start, end });
      setShowPicker(true);
      setTappedHighlight(null);
    }
    // Native selection can collapse when our colour toolbar takes focus. Keep the
    // last range until the reader chooses a colour or dismisses the backdrop.
  }

  function handleHighlightColor(color: HighlightColor) {
    if (!selection) return;
    const selectedText = fullText.slice(selection.start, selection.end);
    if (selectedText.trim()) {
      const range = ranges.find(({ start, end }) => selection.start >= start && selection.end <= end);
      if (range) {
        onHighlight(range.blockId, selection.start - range.start, selection.end - range.start, selectedText, color);
      }
    }
    setShowPicker(false);
    setSelection(null);
  }

  function handleDeleteTapped() {
    if (!tappedHighlight) return;
    onDeleteHighlight(tappedHighlight.id);
    setTappedHighlight(null);
    setShowPicker(false);
  }

  return (
    <View style={{ width: screenWidth, flex: 1, backgroundColor: toneConfig.bg }}>
      {/* Tap backdrop to dismiss picker */}
      {showPicker && (
        <Pressable
          style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, zIndex: 10 }}
          onPress={() => { setShowPicker(false); setSelection(null); setTappedHighlight(null); }}
        />
      )}

      {/* Highlight action bar */}
      {showPicker && (
        <View
          style={{
            position:        "absolute",
            bottom:          insets.bottom + 80,
            left:            screenWidth / 2 - 120,
            width:           240,
            zIndex:          20,
            flexDirection:   "row",
            alignItems:      "center",
            justifyContent:  "center",
            gap:             8,
            backgroundColor: palette.dark.surfaceRaised,
            borderRadius:    28,
            paddingHorizontal: 14,
            paddingVertical:   8,
            borderWidth:     0.5,
            borderColor:     palette.dark.borderStrong,
            shadowColor:     "#000",
            shadowOffset:    { width: 0, height: 4 },
            shadowOpacity:   0.4,
            shadowRadius:    12,
            elevation:       8,
          }}
        >
          {tappedHighlight ? (
            <>
              <Text className="mr-1 font-sans text-[13px] text-content-2">Remove?</Text>
              <Pressable onPress={handleDeleteTapped} accessibilityRole="button" className="min-h-touch justify-center rounded-pill bg-danger-fill px-4">
                <Text className="font-sans-medium text-[13px] text-on-danger">Delete</Text>
              </Pressable>
              <Pressable onPress={() => { setTappedHighlight(null); setShowPicker(false); }} accessibilityRole="button" className="min-h-touch justify-center px-3">
                <Text className="font-sans-medium text-[13px] text-content-2">Cancel</Text>
              </Pressable>
            </>
          ) : (
            HIGHLIGHT_COLORS.map((hc) => (
              <Pressable
                key={hc.id}
                accessibilityRole="button"
                accessibilityLabel={`Highlight ${hc.label.toLowerCase()}`}
                hitSlop={8}
                onPress={() => handleHighlightColor(hc.id)}
                style={{
                  width:           28,
                  height:          28,
                  borderRadius:    99,
                  backgroundColor: hc.bg,
                  borderWidth:     1.5,
                  borderColor:     palette.dark.borderStrong,
                }}
              />
            ))
          )}
        </View>
      )}

      {/* Android disables selection with editable=false. Keep its controlled value fixed,
          suppress typing UI, and allow selection for signed-in readers only. */}
      <Pressable
        onPress={onTap}
        style={{ width: screenWidth, flex: 1 }}
      >
        {fullText ? (
          segments.length === 1 && !segments[0]!.highlight ? (
            // No highlights: render as single TextInput for simplicity + selection
            <TextInput
              ref={selectionInput}
              value={fullText}
              editable={Platform.OS === "android" && isAuthenticated}
              showSoftInputOnFocus={false}
              caretHidden
              onPressIn={focusSelection}
              onChangeText={() => {}}
              multiline
              scrollEnabled
              onSelectionChange={handleSelectionChange}
              style={{
                color:             toneConfig.fg,
                fontFamily:        READER_BODY.fontFamily,
                fontSize,
                lineHeight:        fontSize * READER_LINE,
                paddingHorizontal: 28,
                paddingTop:        insets.top + 72,
                paddingBottom:     insets.bottom + 112,
                textAlignVertical: "top",
              }}
            />
          ) : (
            // Has highlights: render segmented text + a transparent TextInput overlay for selection
            <View style={{ flex: 1 }}>
              {/* Rendered text with coloured highlight segments */}
              <View
                style={{
                  paddingHorizontal: 28,
                  paddingTop:        insets.top + 72,
                  paddingBottom:     insets.bottom + 112,
                }}
                pointerEvents="none"
              >
                <Text style={{ color: toneConfig.fg, fontFamily: READER_BODY.fontFamily, fontSize, lineHeight: fontSize * READER_LINE }}>
                  {segments.map((seg, i) => (
                    <Text
                      key={i}
                      style={seg.highlight
                        ? { backgroundColor: readerHighlights[seg.highlight].bg, color: readerHighlights[seg.highlight].text }
                        : undefined
                      }
                    >
                      {seg.text}
                    </Text>
                  ))}
                </Text>
              </View>

              {/* Transparent TextInput overlay purely for selection detection */}
              {isAuthenticated && (
                <TextInput
                  ref={selectionInput}
                  value={fullText}
                  editable={Platform.OS === "android"}
                  showSoftInputOnFocus={false}
                  caretHidden
                  onPressIn={focusSelection}
                  onChangeText={() => {}}
                  multiline
                  onSelectionChange={handleSelectionChange}
                  style={{
                    position:          "absolute",
                    top:               0,
                    left:              0,
                    right:             0,
                    bottom:            0,
                    paddingHorizontal: 28,
                    paddingTop:        insets.top + 72,
                    paddingBottom:     insets.bottom + 112,
                    fontFamily:        READER_BODY.fontFamily,
                    fontSize,
                    lineHeight:        fontSize * READER_LINE,
                    color:             "transparent",
                    backgroundColor:   "transparent",
                    textAlignVertical: "top",
                  }}
                />
              )}
            </View>
          )
        ) : (
          <Text className="mt-[120px] px-8 text-center font-display-italic text-[18px]" style={{ color: toneConfig.textMuted }}>
            Empty page
          </Text>
        )}
      </Pressable>

      <Text numberOfLines={1} accessibilityElementsHidden importantForAccessibility="no"
        className="absolute left-0 right-0 text-center font-mono text-[10px] uppercase tracking-[1.2px]"
        style={{ bottom: insets.bottom + 52, color: toneConfig.textMuted }}>
        · {pageNumber} · / {title}
      </Text>

      {(polls.length > 0 || pollError || (onComment && textBlocks.length > 0) || (isAuthenticated && highlights.length > 0)) && (
        <View style={{ paddingHorizontal: 24, paddingBottom: insets.bottom + 76, gap: 8 }}>
          {pollError && <Text accessibilityRole="alert" style={{ color: toneConfig.fg }}>Could not load polls.</Text>}
          {polls.length > 0 && (
            <ScrollView style={{ maxHeight: 170 }} contentContainerStyle={{ gap: 12 }}>
              {polls.map(poll => (
                <View key={poll.id} style={{ borderTopWidth: 1, borderColor: toneConfig.fg + "44", paddingTop: 8, gap: 4 }}>
                  <Text className="font-display text-[17px]" style={{ color: toneConfig.fg }}>{poll.question}</Text>
                  {poll.options.map(option => {
                    const selected = option.id === poll.myVotedOption;
                    return (
                      <Pressable key={option.id} accessibilityRole="button" accessibilityState={{ selected, disabled: !onVote }}
                        disabled={!onVote} onPress={() => onVote?.(poll, option.id)}
                        style={{ padding: 8, borderWidth: 1, borderRadius: radius.md, minHeight: 44, justifyContent: "center", borderColor: selected ? toneConfig.accent : toneConfig.fg + "44" }}>
                        <Text style={{ color: toneConfig.fg }}>{option.label} · {option.votes}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              ))}
            </ScrollView>
          )}
          {onComment && textBlocks.length > 0 && (
            <ScrollView horizontal contentContainerStyle={{ gap: 8 }}>
              {textBlocks.map((block, index) => (
                <Pressable key={block.id} accessibilityRole="button" onPress={() => onComment(block.id)}
                  style={{ borderWidth: 1, borderColor: toneConfig.rule, borderRadius: radius.pill, paddingHorizontal: 14, minHeight: 40, justifyContent: "center" }}>
                  <Text style={{ color: toneConfig.fg, fontFamily: fonts.sansMedium, fontSize: 14 }}>{textBlocks.length === 1 ? "Comments" : "Comments · Block " + (index + 1)}</Text>
                </Pressable>
              ))}
            </ScrollView>
          )}
          {isAuthenticated && highlights.length > 0 && (
            <ScrollView horizontal contentContainerStyle={{ gap: 8 }}>
              {highlights.map((highlight) => (
                <Pressable
                  key={highlight.id}
                  accessibilityRole="button"
                  accessibilityLabel={`Manage highlight “${highlight.selected_text}”`}
                  onPress={() => { setTappedHighlight(highlight); setShowPicker(true); }}
                  style={{ maxWidth: screenWidth - 48, borderWidth: 1, borderColor: toneConfig.rule, borderRadius: radius.pill, paddingHorizontal: 14, minHeight: 40, justifyContent: "center" }}
                >
                  <Text numberOfLines={1} style={{ color: toneConfig.fg }}>
                    Highlight “{highlight.selected_text}”
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          )}
        </View>
      )}
    </View>
  );
}
