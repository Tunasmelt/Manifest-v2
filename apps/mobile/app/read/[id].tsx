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
import { mobileNeonRead } from "@/lib/neon-editor";
import { sendReaderInteraction, type Poll } from "@manifest/db/interactions";
import { CommentsSheet } from "@/components/reader/CommentsSheet";
import { readerHighlightRow, sendReaderActivity, type ReaderHighlightRow } from "@manifest/db/highlights";
import { readerPaperTones } from "@manifest/config/theme";
import { readerBlockText } from "@manifest/types";
import { mobileFirebase } from "@/lib/firebase";
import { useAuth } from "@/lib/auth-context";


type Document = { title: string; isPublic: boolean };
type Page = { id: string; content: unknown };
type HighlightRow = ReaderHighlightRow;
type HighlightColor = HighlightRow["color"];

// ── Paper tones ──────────────────────────────────────────────────────────────

const TONES = readerPaperTones;
type ToneKey = keyof typeof TONES;

const TONE_KEYS = Object.keys(TONES) as ToneKey[];

// ── Highlight colors ─────────────────────────────────────────────────────────

const HIGHLIGHT_COLORS: { id: HighlightColor; bg: string; label: string }[] = [
  { id: "yellow", bg: "rgba(255,235,59,0.45)",  label: "Yellow" },
  { id: "green",  bg: "rgba(129,199,132,0.45)", label: "Green"  },
  { id: "blue",   bg: "rgba(100,181,246,0.45)", label: "Blue"   },
  { id: "pink",   bg: "rgba(240,98,146,0.35)",  label: "Pink"   },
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
    chromeTimer.current = setTimeout(() => setShowChrome(false), 3500);
  }, []);

  useEffect(() => { showChromeTemporarily(); }, [showChromeTemporarily]);

  const chromeOpacity = useSharedValue(1);
  useEffect(() => {
    chromeOpacity.value = withTiming(showChrome ? 1 : 0, { duration: 300, easing: Easing.ease });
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
        setDoc({ title: document.title, isPublic: document.contentState === "public" });
        setPages(documentPages);
        // Reader state stays on Firebase; a failure there leaves it empty and keeps the pages.
        if (userId && token === undefined) {
          try {
            const state = await sendReaderActivity(mobileFirebase().functions, { kind: "state", documentId: readerId });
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
    sendReaderInteraction(mobileFirebase().functions, { kind: "listPolls", documentId: id })
      .then(result => { if (active) setPolls(result); })
      .catch(() => { if (active) setPollError(true); });
    return () => { active = false; };
  }, [id, doc, token, user?.id]);

  async function vote(poll: Poll, optionId: string) {
    if (!canSave || !id || pendingPoll) return;
    setPendingPoll(poll.id);
    try {
      const updated = await sendReaderInteraction(mobileFirebase().functions, {
        kind: "setPollVote", documentId: id, pollId: poll.id, optionId: optionId === poll.myVotedOption ? null : optionId,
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
      .then(async () => { await sendReaderActivity(mobileFirebase().functions, { kind: "progress", documentId: id, pageNumber }); })
      .catch(() => undefined);
  }

  async function toggleBookmark() {
    if (!canSave || !id || bookmarkPending) return;
    setBookmarkPending(true);
    try {
      const result = await sendReaderActivity(mobileFirebase().functions, { kind: "bookmark", documentId: id, bookmarked: !bookmarked });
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
      const highlight = await sendReaderActivity(mobileFirebase().functions, {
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
      await sendReaderActivity(mobileFirebase().functions, { kind: "remove", documentId: id, highlightId });
      setHighlights((previous) => previous.filter((highlight) => highlight.id !== highlightId));
    } catch {
      Alert.alert("Could not remove the highlight.");
    }
  }

  // ── Render states ──────────────────────────────────────────────────────────
  if (loading) {
    return (
      <View style={{ flex: 1, backgroundColor: "#14110F", alignItems: "center", justifyContent: "center" }}>
        <ActivityIndicator color="#D4A24C" size="large" />
      </View>
    );
  }

  if (error || !doc) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: "#14110F", alignItems: "center", justifyContent: "center", padding: 24 }}>
        <Text style={{ color: "#F2EDE3", fontSize: 18, textAlign: "center", marginBottom: 16 }}>
          {error ?? "Document not found."}
        </Text>
        <Pressable onPress={() => router.back()} style={{ paddingHorizontal: 20, paddingVertical: 10, backgroundColor: "#D4A24C", borderRadius: 8 }}>
          <Text style={{ color: "#14110F", fontWeight: "600" }}>Go back</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: "#14110F" }}>
      <StatusBar barStyle={tone === "night" || tone === "truedark" ? "light-content" : "dark-content"} />

      {/* ══ Top chrome ════════════════════════════════════════════════════ */}
      <Animated.View
        style={[animatedChromeStyle, {
          position: "absolute", top: 0, left: 0, right: 0, zIndex: 30,
          paddingTop: insets.top + 8, paddingBottom: 12, paddingHorizontal: 20,
          flexDirection: "row", alignItems: "center",
          backgroundColor: "rgba(20,17,15,0.92)",
          borderBottomWidth: 0.5, borderBottomColor: "#332C25",
        }]}
      >
        <Pressable onPress={() => router.back()} hitSlop={12} style={{ marginRight: 12 }}>
          <Text style={{ color: "#C4BBA9", fontSize: 22, lineHeight: 22 }}>←</Text>
        </Pressable>
        <Text numberOfLines={1} style={{ flex: 1, color: "#8A8275", fontSize: 13, fontStyle: "italic", textAlign: "center" }}>
          {doc.title}
        </Text>
        <Text style={{ color: "#5C5648", fontSize: 12, minWidth: 40, textAlign: "right" }}>
          {totalPages ? currentPage + 1 : 0}/{totalPages}
        </Text>
        {canSave && (
          <Pressable accessibilityRole="button" accessibilityLabel={bookmarked ? "Remove bookmark" : "Bookmark"}
            disabled={bookmarkPending} onPress={() => void toggleBookmark()} style={{ marginLeft: 12 }}>
            <Text style={{ color: "#D4A24C", fontSize: 18 }}>{bookmarked ? "★" : "☆"}</Text>
          </Pressable>
        )}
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
          />
        )}
        getItemLayout={(_, index) => ({ length: SCREEN_W, offset: SCREEN_W * index, index })}
        contentContainerStyle={{ backgroundColor: "#14110F" }}
      />

      {commentTarget && id && (
        <CommentsSheet
          key={commentTarget.pageId + ":" + commentTarget.blockId}
          visible documentId={id} pageId={commentTarget.pageId} blockId={commentTarget.blockId}
          onClose={() => setCommentTarget(null)}
        />
      )}

      {/* ══ Bottom chrome ═════════════════════════════════════════════════ */}
      <Animated.View
        style={[animatedChromeStyle, {
          position: "absolute", bottom: 0, left: 0, right: 0, zIndex: 30,
          paddingBottom: insets.bottom + 10, paddingTop: 14, paddingHorizontal: 20,
          backgroundColor: "rgba(20,17,15,0.92)",
          borderTopWidth: 0.5, borderTopColor: "#332C25",
          gap: 16,
        }]}
      >
        <View style={{ height: 2, backgroundColor: "#1C1815", borderRadius: 99, marginBottom: 4 }}>
          <View style={{ width: `${progress * 100}%`, height: "100%", backgroundColor: "#D4A24C", borderRadius: 99 }} />
        </View>

        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
            {TONE_KEYS.map((key) => (
              <Pressable
                key={key}
                accessibilityRole="button"
                accessibilityLabel={TONES[key].label}
                onPress={() => setTone(key)}
                style={{
                  width: 18, height: 18, borderRadius: 99,
                  backgroundColor: TONES[key].bg,
                  borderWidth: key === tone ? 2 : 1,
                  borderColor: key === tone ? "#D4A24C" : "rgba(255,255,255,0.15)",
                }}
              />
            ))}
          </View>

          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <Pressable onPress={() => setFontSize((s) => Math.max(12, s - 1))} hitSlop={8}>
              <Text style={{ color: "#8A8275", fontSize: 13, fontWeight: "600" }}>A−</Text>
            </Pressable>
            <Text style={{ color: "#C4BBA9", fontSize: 12, minWidth: 32, textAlign: "center" }}>{fontSize}</Text>
            <Pressable onPress={() => setFontSize((s) => Math.min(28, s + 1))} hitSlop={8}>
              <Text style={{ color: "#8A8275", fontSize: 16, fontWeight: "600" }}>A+</Text>
            </Pressable>
          </View>

          <Text style={{ color: "#5C5648", fontSize: 11 }}>{etr} min left</Text>
        </View>
      </Animated.View>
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
}) {
  const content    = page.content as { blocks?: { type: string; content?: string; id: string }[] } | null;
  const textBlocks = content?.blocks?.filter((b) => b.type === "text") ?? [];

  let fullText = "";
  const ranges = textBlocks.map((block, index) => {
    if (index > 0) fullText += "\n\n";
    const start = fullText.length;
    fullText += readerBlockText(block.content ?? "");
    return { blockId: block.id, start, end: fullText.length };
  });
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

  function handleSelectionChange(e: { nativeEvent: { selection: { start: number; end: number } } }) {
    const { start, end } = e.nativeEvent.selection;
    if (start !== end && isAuthenticated) {
      setSelection({ start, end });
      setShowPicker(true);
      setTappedHighlight(null);
    } else {
      setShowPicker(false);
      setSelection(null);
    }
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
            backgroundColor: "rgba(20,17,15,0.95)",
            borderRadius:    28,
            paddingHorizontal: 14,
            paddingVertical:   8,
            borderWidth:     0.5,
            borderColor:     "#332C25",
            shadowColor:     "#000",
            shadowOffset:    { width: 0, height: 4 },
            shadowOpacity:   0.4,
            shadowRadius:    12,
            elevation:       8,
          }}
        >
          {tappedHighlight ? (
            <>
              <Text style={{ color: "#8A8275", fontSize: 12, marginRight: 4 }}>Remove?</Text>
              <Pressable onPress={handleDeleteTapped} style={{ paddingHorizontal: 12, paddingVertical: 5, backgroundColor: "#C75A3A", borderRadius: 14 }}>
                <Text style={{ color: "#F2EDE3", fontSize: 12, fontWeight: "600" }}>Delete</Text>
              </Pressable>
              <Pressable onPress={() => { setTappedHighlight(null); setShowPicker(false); }} style={{ paddingHorizontal: 10, paddingVertical: 5 }}>
                <Text style={{ color: "#5C5648", fontSize: 12 }}>Cancel</Text>
              </Pressable>
            </>
          ) : (
            HIGHLIGHT_COLORS.map((hc) => (
              <Pressable
                key={hc.id}
                onPress={() => handleHighlightColor(hc.id)}
                style={{
                  width:           28,
                  height:          28,
                  borderRadius:    99,
                  backgroundColor: hc.bg,
                  borderWidth:     1.5,
                  borderColor:     "rgba(255,255,255,0.3)",
                }}
              />
            ))
          )}
        </View>
      )}

      {/* Text content — using TextInput(editable=false) for selection API */}
      <Pressable
        onPress={onTap}
        style={{ width: screenWidth, flex: 1 }}
      >
        {fullText ? (
          segments.length === 1 && !segments[0]!.highlight ? (
            // No highlights: render as single TextInput for simplicity + selection
            <TextInput
              value={fullText}
              editable={false}
              multiline
              scrollEnabled
              onSelectionChange={handleSelectionChange}
              style={{
                color:             toneConfig.fg,
                fontSize,
                lineHeight:        fontSize * 1.7,
                paddingHorizontal: 32,
                paddingTop:        insets.top + 72,
                paddingBottom:     insets.bottom + 100,
                textAlignVertical: "top",
              }}
            />
          ) : (
            // Has highlights: render segmented text + a transparent TextInput overlay for selection
            <View style={{ flex: 1 }}>
              {/* Rendered text with coloured highlight segments */}
              <View
                style={{
                  paddingHorizontal: 32,
                  paddingTop:        insets.top + 72,
                  paddingBottom:     insets.bottom + 100,
                }}
                pointerEvents="none"
              >
                <Text style={{ color: toneConfig.fg, fontSize, lineHeight: fontSize * 1.7 }}>
                  {segments.map((seg, i) => (
                    <Text
                      key={i}
                      style={seg.highlight
                        ? { backgroundColor: HIGHLIGHT_COLORS.find((c) => c.id === seg.highlight)?.bg }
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
                  value={fullText}
                  editable={false}
                  multiline
                  onSelectionChange={handleSelectionChange}
                  style={{
                    position:          "absolute",
                    top:               0,
                    left:              0,
                    right:             0,
                    bottom:            0,
                    paddingHorizontal: 32,
                    paddingTop:        insets.top + 72,
                    paddingBottom:     insets.bottom + 100,
                    fontSize,
                    lineHeight:        fontSize * 1.7,
                    color:             "transparent",
                    backgroundColor:   "transparent",
                    textAlignVertical: "top",
                  }}
                />
              )}
            </View>
          )
        ) : (
          <Text style={{ color: toneConfig.fg, opacity: 0.3, fontSize: 14, textAlign: "center", marginTop: 60, paddingHorizontal: 32 }}>
            Empty page
          </Text>
        )}
      </Pressable>

      {(polls.length > 0 || pollError || (onComment && textBlocks.length > 0) || (isAuthenticated && highlights.length > 0)) && (
        <View style={{ paddingHorizontal: 24, paddingBottom: insets.bottom + 76, gap: 8 }}>
          {pollError && <Text accessibilityRole="alert" style={{ color: toneConfig.fg }}>Could not load polls.</Text>}
          {polls.length > 0 && (
            <ScrollView style={{ maxHeight: 170 }} contentContainerStyle={{ gap: 12 }}>
              {polls.map(poll => (
                <View key={poll.id} style={{ borderTopWidth: 1, borderColor: toneConfig.fg + "44", paddingTop: 8, gap: 4 }}>
                  <Text style={{ color: toneConfig.fg, fontWeight: "600" }}>{poll.question}</Text>
                  {poll.options.map(option => {
                    const selected = option.id === poll.myVotedOption;
                    return (
                      <Pressable key={option.id} accessibilityRole="button" accessibilityState={{ selected, disabled: !onVote }}
                        disabled={!onVote} onPress={() => onVote?.(poll, option.id)}
                        style={{ padding: 8, borderWidth: 1, borderRadius: 6, borderColor: selected ? toneConfig.fg : toneConfig.fg + "44" }}>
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
                  style={{ borderWidth: 1, borderColor: toneConfig.fg + "44", borderRadius: 6, padding: 8 }}>
                  <Text style={{ color: toneConfig.fg }}>{textBlocks.length === 1 ? "Comments" : "Comments · Block " + (index + 1)}</Text>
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
                  style={{ maxWidth: screenWidth - 48, borderWidth: 1, borderColor: toneConfig.fg + "44", borderRadius: 6, padding: 8 }}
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
