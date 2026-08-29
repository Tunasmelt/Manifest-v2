import { useState, useEffect, useRef, useCallback } from "react";
import {
  View,
  Text,
  TextInput,
  Pressable,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Alert,
  ScrollView,
} from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/auth-context";
import type { Database } from "@manifest/db/types";
import type { Json } from "@manifest/db/types";

type Document     = Database["public"]["Tables"]["documents"]["Row"];
type Page         = Database["public"]["Tables"]["pages"]["Row"];
type ContentState = Document["content_state"];
type Preset       = Document["typography_preset"];

// ── Content state config ──────────────────────────────────────────────────────

const STATE_LABEL: Record<ContentState, string> = {
  private: "Private",
  draft:   "Draft",
  public:  "Published",
};

const STATE_DOT: Record<ContentState, string> = {
  private: "#8A8275",
  draft:   "#7A9472",
  public:  "#C75A3A",
};

const STATE_BG: Record<ContentState, string> = {
  private: "rgba(138,130,117,0.18)",
  draft:   "rgba(122,148,114,0.18)",
  public:  "rgba(199,90,58,0.18)",
};

const STATE_FG: Record<ContentState, string> = {
  private: "#A89F8E",
  draft:   "#A8C29F",
  public:  "#E08263",
};

const NEXT_STATE: Record<ContentState, ContentState | null> = {
  private: "draft",
  draft:   "public",
  public:  null,
};

const PREV_STATE: Record<ContentState, ContentState | null> = {
  private: null,
  draft:   "private",
  public:  "draft",
};

const STATE_DESC: Record<ContentState, string> = {
  private: "Only you can see this document.",
  draft:   "Share with a private link.",
  public:  "Visible to everyone.",
};

// ── Typography presets ────────────────────────────────────────────────────────

const PRESETS: { id: Preset; label: string }[] = [
  { id: "novel",    label: "Novel"    },
  { id: "journal",  label: "Journal"  },
  { id: "magazine", label: "Magazine" },
];

const PRESET_FONT_SIZE: Record<Preset, number> = {
  novel:    17,
  journal:  16,
  magazine: 15,
};

const PRESET_LINE_HEIGHT: Record<Preset, number> = {
  novel:    1.75,
  journal:  1.65,
  magazine: 1.55,
};

// ── TipTap JSON compatibility helpers ─────────────────────────────────────────
//
// The web canvas stores text blocks as TipTap JSON strings.
// Mobile reads and writes the same format so both editors stay in sync.

// Fix 7 + 8: handle hardBreak nodes when extracting, and emit them when
// serialising so that single newlines round-trip correctly between mobile
// (plain text) and web (TipTap HTML renderer).

function extractTextNode(node: unknown): string {
  if (!node || typeof node !== "object") return "";
  const n = node as { type?: string; text?: string; content?: unknown[] };
  // Fix 7: hardBreak → "\n" so soft returns are preserved on mobile read
  if (n.type === "hardBreak") return "\n";
  if (n.text) return n.text;
  if (Array.isArray(n.content)) {
    const sep = n.type === "paragraph" ? "\n\n" : "";
    return n.content.map(extractTextNode).join(sep);
  }
  return "";
}

/** TipTap JSON string → plain text for editing */
function tipTapToPlain(json: string): string {
  try {
    return extractTextNode(JSON.parse(json)).trim();
  } catch {
    return json; // already plain text — fallback for older/corrupted blocks
  }
}

/** Plain text → TipTap JSON string.
 *
 * Fix 8: single \n → hardBreak node so soft returns survive a web render.
 * Double+ \n → paragraph break (unchanged).
 */
function plainToTipTap(text: string): string {
  const paragraphs = text
    .split(/\n{2,}/)
    .map((para) => para.trim())
    .filter(Boolean)
    .map((para) => {
      const lines = para.split("\n");
      const content: unknown[] = [];
      lines.forEach((line, i) => {
        if (line) content.push({ type: "text", text: line });
        // insert hardBreak between lines (not after the last one)
        if (i < lines.length - 1) content.push({ type: "hardBreak" });
      });
      return { type: "paragraph", content };
    });

  return JSON.stringify({
    type:    "doc",
    content: paragraphs.length > 0 ? paragraphs : [{ type: "paragraph" }],
  });
}

// ── Page content helpers ──────────────────────────────────────────────────────

type Block = {
  id:       string;
  type:     string;
  content?: string;
  x:        number;
  y:        number;
  width:    number;
  height:   number;
};

// ── Non-text block display ────────────────────────────────────────────────────

const BLOCK_ICON: Record<string, string> = {
  image:  "🖼",
  shape:  "⬡",
  line:   "─",
  embed:  "▣",
};

const BLOCK_LABEL: Record<string, string> = {
  image:  "Image",
  shape:  "Shape",
  line:   "Divider",
  embed:  "Embed",
};

function getNonTextBlocks(content: Json): Block[] {
  const c = content as { blocks?: Block[] } | null;
  return (c?.blocks ?? []).filter((b) => b.type !== "text");
}

/** Extract the plain text from the first text block of a page's content JSON */
function getPageText(content: Json): string {
  const c  = content as { blocks?: Block[] } | null;
  const tb = c?.blocks?.find((b) => b.type === "text");
  if (!tb?.content) return "";
  return tipTapToPlain(tb.content);
}

/** Produce new pages.content with the first text block updated.
 *  Non-text blocks (images etc.) are preserved unchanged.
 */
function buildPageContent(content: Json, text: string): Json {
  const c        = (content as { blocks?: Block[] }) ?? { blocks: [] };
  const existing = c.blocks ?? [];
  const tbIdx    = existing.findIndex((b) => b.type === "text");
  const prev     = tbIdx >= 0 ? existing[tbIdx] : undefined;

  const newBlock: Block = {
    id:      prev?.id ?? `m-text-${Date.now()}`,
    type:    "text",
    content: plainToTipTap(text),
    x: 0, y: 0, width: 100, height: 100,
  };

  if (tbIdx >= 0) {
    const updated = [...existing];
    updated[tbIdx] = newBlock;
    return { blocks: updated };
  }
  // No text block yet — prepend one, keep image blocks
  return { blocks: [newBlock, ...existing.filter((b) => b.type !== "text")] };
}

/** Count total words across an array of plain-text strings */
function countWords(texts: string[]): number {
  return texts.join(" ").split(/\s+/).filter(Boolean).length;
}

// ─────────────────────────────────────────────────────────────────────────────
// Screen
// ─────────────────────────────────────────────────────────────────────────────

export default function MobileEditorScreen() {
  const { id }   = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const router   = useRouter();

  // ── Document meta ──────────────────────────────────────────────────────────
  const [doc,          setDoc]          = useState<Document | null>(null);
  const [title,        setTitle]        = useState("Untitled");
  const [preset,       setPreset]       = useState<Preset>("novel");
  const [contentState, setContentState] = useState<ContentState>("private");

  // ── Pages ──────────────────────────────────────────────────────────────────
  const [pages,       setPages]       = useState<Page[]>([]);
  const [pageIndex,   setPageIndex]   = useState(0);
  const [editedTexts, setEditedTexts] = useState<Record<string, string>>({});

  // ── UI states ──────────────────────────────────────────────────────────────
  const [loading,        setLoading]        = useState(true);
  const [saveStatus,     setSaveStatus]     = useState<"saved" | "saving" | "unsaved">("saved");
  const [isStateChanging, setIsStateChanging] = useState(false);

  // ── Stable refs — mirror state so callbacks don't need state in deps ───────
  // Fix 1: use refs inside timer callbacks so handleTextChange is stable
  const pagesRef        = useRef<Page[]>([]);
  const editedTextsRef  = useRef<Record<string, string>>({});
  const titleRef        = useRef("Untitled");

  // Keep refs in sync
  pagesRef.current       = pages;
  editedTextsRef.current = editedTexts;
  titleRef.current       = title;

  // ── Timer refs ────────────────────────────────────────────────────────────
  // Fix 10: tracked in a ref so unmount cleanup can clear all of them
  const saveTimers   = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const titleTimer   = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ── Guard refs (prevent double-tap race conditions) ───────────────────────
  const isAddingPageRef  = useRef(false); // Fix 3
  const isGoingBackRef   = useRef(false); // Fix 2

  // ── Cleanup all timers on unmount (Fix 10) ────────────────────────────────
  useEffect(() => {
    return () => {
      if (titleTimer.current) clearTimeout(titleTimer.current);
      Object.values(saveTimers.current).forEach(clearTimeout);
    };
  }, []);

  // ── Word-count tracking for writing sessions ─────────────────────────────
  // Tracks the last word count we persisted to the DB so we can compute the
  // delta on each save and increment the writing_sessions counter.
  const lastSavedWordCountRef = useRef(0); // initialised to doc.word_count on load

  // ── Core: save a single page immediately (no debounce) ───────────────────
  // Used both by the debounce timer AND by the back-flush (Fix 2).
  const savePageNow = useCallback(async (
    pid:         string,
    text:        string,
    pageContent: Json,
  ): Promise<void> => {
    const newContent = buildPageContent(pageContent, text);
    const wc = countWords(
      pagesRef.current.map((p) => (p.id === pid ? text : (editedTextsRef.current[p.id] ?? "")))
    );

    await Promise.all([
      supabase
        .from("pages")
        .update({ content: newContent, updated_at: new Date().toISOString() })
        .eq("id", pid),
      supabase
        .from("documents")
        .update({ word_count: wc, updated_at: new Date().toISOString() })
        .eq("id", id),
    ]);

    // Record words added in today's writing session (positive delta only)
    const delta = wc - lastSavedWordCountRef.current;
    lastSavedWordCountRef.current = wc;

    if (delta > 0 && user) {
      // Use LOCAL calendar date (not UTC) so users in e.g. UTC−5 who write at
      // 10 PM don't get credited to tomorrow's date.
      const now = new Date();
      const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
      // Fire-and-forget: writing session is best-effort, not critical path
      void supabase.rpc("upsert_writing_session", {
        p_user_id: user.id,
        p_date:    today,
        p_words:   delta,
      });
    }
  }, [id, user]);

  // ── Load document + pages ─────────────────────────────────────────────────
  useEffect(() => {
    if (!id || !user) return;

    async function load() {
      const [docRes, pagesRes] = await Promise.all([
        supabase
          .from("documents")
          .select("*")
          .eq("id", id)
          .eq("owner_id", user!.id)
          .single(),
        supabase
          .from("pages")
          .select("*")
          .eq("document_id", id)
          .order("position", { ascending: true }),
      ]);

      if (docRes.error || !docRes.data) {
        router.back();
        return;
      }

      const d = docRes.data;
      setDoc(d);
      setTitle(d.title);
      setPreset(d.typography_preset);
      setContentState(d.content_state);
      // Seed the last-saved word count so the first save delta is correct
      lastSavedWordCountRef.current = d.word_count;

      let ps = pagesRes.data ?? [];

      // Fix 6: if no pages exist (e.g. first-page insert failed in create flow),
      // auto-create one so the editor is always functional.
      if (ps.length === 0) {
        const { data: newPage } = await supabase
          .from("pages")
          .insert({ document_id: id, position: 0, content: { blocks: [] } })
          .select()
          .single();
        if (newPage) {
          ps = [newPage];
          await supabase
            .from("documents")
            .update({ page_count: 1, updated_at: new Date().toISOString() })
            .eq("id", id);
        }
      }

      setPages(ps);

      const texts: Record<string, string> = {};
      for (const p of ps) {
        texts[p.id] = getPageText(p.content);
      }
      setEditedTexts(texts);
      setLoading(false);
    }

    void load();
  }, [id, user]);

  // ── Derived ───────────────────────────────────────────────────────────────
  const currentPage = pages[pageIndex] ?? null;
  const currentText = currentPage ? (editedTexts[currentPage.id] ?? "") : "";
  const wordCount   = countWords(pages.map((p) => editedTexts[p.id] ?? ""));

  // ── Text change (Fix 1: stable callback, refs inside timer) ───────────────
  const handleTextChange = useCallback((text: string) => {
    // Read current page from ref — no state dep needed
    const page = pagesRef.current[pageIndex];
    if (!page) return;
    const pid = page.id;

    setEditedTexts((prev) => ({ ...prev, [pid]: text }));
    setSaveStatus("unsaved");

    if (saveTimers.current[pid]) clearTimeout(saveTimers.current[pid]);
    saveTimers.current[pid] = setTimeout(() => {
      delete saveTimers.current[pid];
      setSaveStatus("saving");
      void savePageNow(pid, text, page.content).then(() => setSaveStatus("saved"));
    }, 1800);
  // Fix 1: only pageIndex and savePageNow in deps — editedTexts/pages read
  // from refs, so this callback is stable across keystrokes.
  }, [pageIndex, savePageNow]);

  // ── Title change ──────────────────────────────────────────────────────────
  const handleTitleChange = useCallback((text: string) => {
    setTitle(text);
    setSaveStatus("unsaved");
    if (titleTimer.current) clearTimeout(titleTimer.current);
    titleTimer.current = setTimeout(async () => {
      titleTimer.current = null;
      if (!id) return;
      setSaveStatus("saving");
      await supabase
        .from("documents")
        .update({ title: text.trim() || "Untitled", updated_at: new Date().toISOString() })
        .eq("id", id);
      setSaveStatus("saved");
    }, 1800);
  }, [id]);

  // ── Preset change ─────────────────────────────────────────────────────────
  const handlePresetChange = useCallback(async (p: Preset) => {
    if (!id) return;
    setPreset(p);
    setSaveStatus("saving");
    await supabase
      .from("documents")
      .update({ typography_preset: p, updated_at: new Date().toISOString() })
      .eq("id", id);
    setSaveStatus("saved");
  }, [id]);

  // ── Content state change (Fix 5 + 6: capture prev, guard against double-tap)
  const handleStateChange = useCallback((to: ContentState) => {
    if (!id || isStateChanging) return;
    // Fix 5: capture the state we're leaving *before* the optimistic update
    const prevState = contentState;
    setIsStateChanging(true);
    setContentState(to);
    supabase
      .from("documents")
      .update({ content_state: to, updated_at: new Date().toISOString() })
      .eq("id", id)
      .then(({ error }) => {
        setIsStateChanging(false);
        if (error) {
          setContentState(prevState); // correct revert target
          Alert.alert("Error", "Couldn't update content state. Please try again.");
        }
      });
  // Fix 6: isStateChanging is read as local state but also prevents re-entry
  }, [id, contentState, isStateChanging]);

  const showStateMenu = useCallback(() => {
    if (isStateChanging) return;
    const next = NEXT_STATE[contentState];
    const prev = PREV_STATE[contentState];

    const buttons: Parameters<typeof Alert.alert>[2] = [];
    if (next) {
      buttons.push({
        text: `Move to ${STATE_LABEL[next]}`,
        onPress: () => handleStateChange(next),
      });
    }
    if (prev) {
      buttons.push({
        text: `Roll back to ${STATE_LABEL[prev]}`,
        style: "destructive",
        onPress: () => handleStateChange(prev),
      });
    }
    buttons.push({ text: "Cancel", style: "cancel" });
    Alert.alert(STATE_LABEL[contentState], STATE_DESC[contentState], buttons);
  }, [contentState, handleStateChange, isStateChanging]);

  // ── Back — flush all pending saves first (Fix 2) ──────────────────────────
  const handleBack = useCallback(async () => {
    if (isGoingBackRef.current) return;
    isGoingBackRef.current = true;

    const pendingPids = Object.keys(saveTimers.current);
    const hasPendingTitle = titleTimer.current !== null;

    if (pendingPids.length > 0 || hasPendingTitle) {
      setSaveStatus("saving");

      // Flush title timer
      if (titleTimer.current) {
        clearTimeout(titleTimer.current);
        titleTimer.current = null;
        const t = titleRef.current.trim() || "Untitled";
        if (id) {
          await supabase
            .from("documents")
            .update({ title: t, updated_at: new Date().toISOString() })
            .eq("id", id);
        }
      }

      // Flush all pending page saves in parallel
      await Promise.all(
        pendingPids.map((pid) => {
          const t = saveTimers.current[pid];
          if (t !== undefined) clearTimeout(t);
          delete saveTimers.current[pid];
          const text = editedTextsRef.current[pid] ?? "";
          const page = pagesRef.current.find((p) => p.id === pid);
          if (!page) return Promise.resolve();
          return savePageNow(pid, text, page.content);
        })
      );
    }

    router.back();
  }, [id, savePageNow]);

  // ── Add page (Fix 3: guard against double-tap race) ───────────────────────
  const addPage = useCallback(async () => {
    if (!id || isAddingPageRef.current) return;
    isAddingPageRef.current = true;
    try {
      // Fix 3: read position from ref so even a rapid second tap gets the
      // correct position rather than using stale state.
      const position = pagesRef.current.length;
      const { data, error } = await supabase
        .from("pages")
        .insert({ document_id: id, position, content: { blocks: [] } })
        .select()
        .single();

      if (error || !data) {
        Alert.alert("Error", "Couldn't add page. Please try again.");
        return;
      }

      setPages((prev) => [...prev, data]);
      setEditedTexts((prev) => ({ ...prev, [data.id]: "" }));
      await supabase
        .from("documents")
        .update({ page_count: position + 1, updated_at: new Date().toISOString() })
        .eq("id", id);
      setPageIndex(position);
    } finally {
      isAddingPageRef.current = false;
    }
  }, [id]);

  // ── Delete current page (Fix 4: clear pending timer for deleted page) ─────
  const deletePage = useCallback(() => {
    if (pages.length <= 1) {
      Alert.alert("Can't delete", "A document must have at least one page.");
      return;
    }
    const page = currentPage;
    if (!page || !id) return;

    Alert.alert("Delete page?", "This can't be undone.", [
      { text: "Cancel", style: "cancel" },
      {
        text:  "Delete",
        style: "destructive",
        onPress: async () => {
          // Fix 4: cancel any pending save for the page being deleted before
          // removing it from the DB — prevents a post-delete Supabase write
          const t = saveTimers.current[page.id];
          if (t !== undefined) {
            clearTimeout(t);
            delete saveTimers.current[page.id];
          }

          await supabase.from("pages").delete().eq("id", page.id);

          const remaining = pages.filter((p) => p.id !== page.id);
          await Promise.all(
            remaining.map((p, i) =>
              supabase.from("pages").update({ position: i }).eq("id", p.id)
            )
          );
          await supabase
            .from("documents")
            .update({ page_count: remaining.length, updated_at: new Date().toISOString() })
            .eq("id", id);

          const updatedPages = remaining.map((p, i) => ({ ...p, position: i }));
          setPages(updatedPages);
          setEditedTexts((prev) => {
            const next = { ...prev };
            delete next[page.id];
            return next;
          });
          setPageIndex((i) => Math.min(i, updatedPages.length - 1));
        },
      },
    ]);
  }, [currentPage, pages, id]);

  // ── Render ────────────────────────────────────────────────────────────────

  if (loading) {
    return (
      <SafeAreaView
        style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#14110F" }}
        edges={["top"]}
      >
        <ActivityIndicator color="#D4A24C" size="large" />
      </SafeAreaView>
    );
  }

  if (!doc) return null;

  const fontSize   = PRESET_FONT_SIZE[preset];
  const lineHeight = PRESET_LINE_HEIGHT[preset];

  // Fix 9: collapse dots to "N / M" text for documents with many pages so
  // the bottom bar doesn't overflow on narrow screens.
  const USE_DOTS = pages.length <= 7;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#14110F" }} edges={["top"]}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        style={{ flex: 1 }}
        keyboardVerticalOffset={0}
      >
        {/* ── Top bar ─────────────────────────────────────────────────────── */}
        <View
          style={{
            flexDirection:     "row",
            alignItems:        "center",
            paddingHorizontal: 16,
            paddingVertical:   10,
            borderBottomWidth: 0.5,
            borderBottomColor: "#332C25",
            gap: 8,
          }}
        >
          {/* Back — flushes pending saves first (Fix 2) */}
          <Pressable
            onPress={() => void handleBack()}
            hitSlop={10}
            style={{ padding: 4, marginLeft: -4 }}
          >
            <Text style={{ color: "#8A8275", fontSize: 20, lineHeight: 20 }}>←</Text>
          </Pressable>

          {/* Format chip */}
          <View
            style={{
              paddingHorizontal: 8,
              paddingVertical:   3,
              backgroundColor:   "#1C1815",
              borderRadius:      99,
              borderWidth:       0.5,
              borderColor:       "#332C25",
            }}
          >
            <Text
              style={{
                color:         "#8A8275",
                fontSize:      10,
                textTransform: "uppercase",
                letterSpacing: 0.8,
              }}
            >
              {doc.format}
            </Text>
          </View>

          {/* Title input */}
          <TextInput
            value={title}
            onChangeText={handleTitleChange}
            placeholder="Untitled"
            placeholderTextColor="#3D352D"
            maxLength={120}
            style={{
              flex:       1,
              color:      "#C4BBA9",
              fontSize:   14,
              fontWeight: "500",
            }}
          />

          {/* Save status */}
          <Text
            style={{
              fontSize: 11,
              color:    saveStatus === "saving" ? "#D4A24C" : "#3D352D",
            }}
          >
            {saveStatus === "saving" ? "Saving…" : saveStatus === "saved" ? "Saved" : "•"}
          </Text>

          {/* Content state pill (Fix 6: disabled while a change is in-flight) */}
          <Pressable
            onPress={showStateMenu}
            disabled={isStateChanging}
            style={{
              flexDirection:     "row",
              alignItems:        "center",
              gap:               5,
              paddingHorizontal: 9,
              paddingVertical:   4,
              backgroundColor:   STATE_BG[contentState],
              borderRadius:      99,
              borderWidth:       0.5,
              borderColor:       STATE_FG[contentState] + "44",
              opacity:           isStateChanging ? 0.5 : 1,
            }}
          >
            <View
              style={{
                width:           5,
                height:          5,
                borderRadius:    99,
                backgroundColor: STATE_DOT[contentState],
              }}
            />
            <Text
              style={{
                color:         STATE_FG[contentState],
                fontSize:      10,
                fontWeight:    "500",
                textTransform: "uppercase",
                letterSpacing: 0.6,
              }}
            >
              {isStateChanging ? "…" : STATE_LABEL[contentState]}
            </Text>
          </Pressable>

          {/* M8 phase 1: read-only Skia canvas preview, additive — see
              apps/mobile/app/canvas-preview/[id].tsx */}
          <Pressable
            onPress={() => router.push(`/canvas-preview/${id}`)}
            style={{
              paddingHorizontal: 9,
              paddingVertical:   4,
              borderRadius:      99,
              borderWidth:       0.5,
              borderColor:       "#332C25",
            }}
          >
            <Text style={{ color: "#8A8275", fontSize: 10, textTransform: "uppercase", letterSpacing: 0.6 }}>
              Canvas
            </Text>
          </Pressable>
        </View>

        {/* ── Typography preset strip ──────────────────────────────────────── */}
        <View
          style={{
            flexDirection:     "row",
            paddingHorizontal: 16,
            paddingVertical:   8,
            borderBottomWidth: 0.5,
            borderBottomColor: "#332C25",
            gap: 6,
          }}
        >
          {PRESETS.map((p) => (
            <Pressable
              key={p.id}
              onPress={() => void handlePresetChange(p.id)}
              style={{
                paddingHorizontal: 12,
                paddingVertical:   5,
                borderRadius:      8,
                backgroundColor:   preset === p.id ? "#D4A24C" : "#1C1815",
                borderWidth:       0.5,
                borderColor:       preset === p.id ? "#D4A24C" : "#332C25",
              }}
            >
              <Text
                style={{
                  color:      preset === p.id ? "#14110F" : "#8A8275",
                  fontSize:   12,
                  fontWeight: preset === p.id ? "600" : "400",
                }}
              >
                {p.label}
              </Text>
            </Pressable>
          ))}
        </View>

        {/* ── Writing area ─────────────────────────────────────────────────── */}
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ flexGrow: 1 }}
          keyboardDismissMode="interactive"
          showsVerticalScrollIndicator={false}
        >
          <TextInput
            value={currentText}
            onChangeText={handleTextChange}
            placeholder={pageIndex === 0 ? "Begin writing…" : `Page ${pageIndex + 1}`}
            placeholderTextColor="#3D352D"
            multiline
            scrollEnabled={false}
            textAlignVertical="top"
            autoCapitalize="sentences"
            autoCorrect
            style={{
              flex:              1,
              minHeight:         400,
              paddingHorizontal: 24,
              paddingTop:        32,
              paddingBottom:     24,
              color:             "#F2EDE3",
              fontSize:          fontSize,
              lineHeight:        fontSize * lineHeight,
              fontFamily:        Platform.OS === "ios" ? "Georgia" : "serif",
            }}
          />

          {/* ── Non-text block indicators ─────────────────────────────────── */}
          {(() => {
            const nonText = currentPage ? getNonTextBlocks(currentPage.content) : [];
            if (nonText.length === 0) return null;
            return (
              <View style={{ paddingHorizontal: 24, paddingBottom: 32, gap: 6 }}>
                <Text
                  style={{
                    fontSize:      9,
                    fontFamily:    Platform.OS === "ios" ? "Menlo" : "monospace",
                    color:         "#3D352D",
                    letterSpacing: 0.8,
                    textTransform: "uppercase",
                    marginBottom:  4,
                  }}
                >
                  This page also contains
                </Text>
                {nonText.map((block) => (
                  <View
                    key={block.id}
                    style={{
                      flexDirection:  "row",
                      alignItems:     "center",
                      gap:            8,
                      paddingVertical:   7,
                      paddingHorizontal: 10,
                      borderRadius:   6,
                      backgroundColor: "#1C1815",
                      borderWidth:     0.5,
                      borderColor:    "#332C25",
                    }}
                  >
                    <Text style={{ fontSize: 14 }}>
                      {BLOCK_ICON[block.type] ?? "□"}
                    </Text>
                    <Text
                      style={{
                        fontSize:   12,
                        color:      "#6B6560",
                        fontFamily: Platform.OS === "ios" ? "Menlo" : "monospace",
                        flex:       1,
                      }}
                    >
                      {BLOCK_LABEL[block.type] ?? block.type} block
                    </Text>
                    <Text
                      style={{
                        fontSize:      9,
                        color:         "#3D352D",
                        fontFamily:    Platform.OS === "ios" ? "Menlo" : "monospace",
                        letterSpacing: 0.5,
                        textTransform: "uppercase",
                      }}
                    >
                      web only
                    </Text>
                  </View>
                ))}
              </View>
            );
          })()}
        </ScrollView>

        {/* ── Bottom bar ───────────────────────────────────────────────────── */}
        <View
          style={{
            flexDirection:     "row",
            alignItems:        "center",
            justifyContent:    "space-between",
            paddingHorizontal: 16,
            paddingVertical:   10,
            borderTopWidth:    0.5,
            borderTopColor:    "#332C25",
            backgroundColor:   "#14110F",
          }}
        >
          {/* Word count */}
          <Text style={{ color: "#5C5648", fontSize: 11, minWidth: 60 }}>
            {wordCount} {wordCount === 1 ? "word" : "words"}
          </Text>

          {/* Page navigation — dots for ≤7 pages, "N / M" text for more (Fix 9) */}
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <Pressable
              onPress={() => setPageIndex((i) => Math.max(0, i - 1))}
              disabled={pageIndex === 0}
              hitSlop={10}
            >
              <Text style={{ color: pageIndex === 0 ? "#3D352D" : "#8A8275", fontSize: 16 }}>
                ←
              </Text>
            </Pressable>

            {USE_DOTS ? (
              <View style={{ flexDirection: "row", gap: 5, alignItems: "center" }}>
                {pages.map((_, i) => (
                  <Pressable key={i} onPress={() => setPageIndex(i)} hitSlop={6}>
                    <View
                      style={{
                        width:           i === pageIndex ? 16 : 5,
                        height:          5,
                        borderRadius:    99,
                        backgroundColor: i === pageIndex ? "#D4A24C" : "#332C25",
                      }}
                    />
                  </Pressable>
                ))}
              </View>
            ) : (
              <Text style={{ color: "#8A8275", fontSize: 12, minWidth: 40, textAlign: "center" }}>
                {pageIndex + 1} / {pages.length}
              </Text>
            )}

            <Pressable
              onPress={() => setPageIndex((i) => Math.min(pages.length - 1, i + 1))}
              disabled={pageIndex === pages.length - 1}
              hitSlop={10}
            >
              <Text
                style={{
                  color:   pageIndex === pages.length - 1 ? "#3D352D" : "#8A8275",
                  fontSize: 16,
                }}
              >
                →
              </Text>
            </Pressable>
          </View>

          {/* Page actions */}
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10, minWidth: 60, justifyContent: "flex-end" }}>
            {pages.length > 1 && (
              <Pressable onPress={deletePage} hitSlop={10}>
                <Text style={{ color: "#5C5648", fontSize: 18, lineHeight: 18 }}>−</Text>
              </Pressable>
            )}
            <Pressable onPress={() => void addPage()} hitSlop={10}>
              <Text style={{ color: "#D4A24C", fontSize: 13, fontWeight: "600" }}>
                + page
              </Text>
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
