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
  BackHandler,
  ScrollView,
} from "react-native";
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/auth-context";
import { mobileFirebase } from "@/lib/firebase";
import { readDocument, sendDocumentCommand } from "@manifest/db/documents";
import { listDocumentPages } from "@manifest/db/pages";
import type { CanvasContent, ContentState, Document, Page, TypographyPreset as Preset } from "@manifest/types";

type SaveStatus = "saved" | "saving" | "unsaved" | "offline" | "error";

const SAVE_LABEL: Record<SaveStatus, string> = {
  saved: "Saved",
  saving: "Saving…",
  unsaved: "Unsaved",
  offline: "Offline",
  error: "Save failed",
};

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

const BLOCK_ICON: Record<string, string> = {
  image: "🖼",
  quote: "❝",
  highlight: "▣",
};

const BLOCK_LABEL: Record<string, string> = {
  image: "Image",
  quote: "Quote",
  highlight: "Highlight",
};

function getNonTextBlocks(content: CanvasContent) {
  return content.blocks.filter((block) => block.type !== "text");
}

function getPageText(content: CanvasContent): string {
  const block = content.blocks.find((item) => item.type === "text");
  return block ? tipTapToPlain(block.content) : "";
}

function buildPageContent(content: CanvasContent, text: string): CanvasContent {
  const existing = content.blocks.find((block) => block.type === "text");
  const nextText = plainToTipTap(text);
  if (existing) {
    return { blocks: content.blocks.map((block) => block === existing ? { ...existing, content: nextText } : block) };
  }
  return { blocks: [{
    id: "mobile-text",
    type: "text",
    content: nextText,
    x: 0, y: 0, width: 100,
    alignment: "left",
  }, ...content.blocks] };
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
  const { user, loading: authLoading } = useAuth();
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
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("saved");
  const [loadError, setLoadError] = useState<string>();
  const [isStateChanging, setIsStateChanging] = useState(false);
  const pagesRef = useRef<Page[]>([]);
  const pendingTexts = useRef(new Map<string, string>());
  const pendingTitle = useRef<string | undefined>(undefined);
  const pendingPreset = useRef<Preset | undefined>(undefined);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const inFlight = useRef<Promise<boolean> | null>(null);
  const isAddingPageRef = useRef(false);
  const isGoingBackRef = useRef(false);

  function replacePages(change: (pages: Page[]) => Page[]) {
    pagesRef.current = change(pagesRef.current);
    setPages(pagesRef.current);
  }

  const savePending = useCallback((): Promise<boolean> => {
    if (inFlight.current) return inFlight.current;
    const flush = async () => {
      if (!pendingTexts.current.size && pendingTitle.current === undefined && pendingPreset.current === undefined) return true;
      const functions = mobileFirebase().functions;
      setSaveStatus("saving");
      const nextTitle = pendingTitle.current;
      const nextPreset = pendingPreset.current;

      if (nextTitle !== undefined || nextPreset !== undefined) {
        await sendDocumentCommand(functions, {
          kind: "metadata", documentId: id,
          ...(nextTitle !== undefined && { title: nextTitle }),
          ...(nextPreset !== undefined && { typographyPreset: nextPreset }),
        });
        if (pendingTitle.current === nextTitle) pendingTitle.current = undefined;
        if (pendingPreset.current === nextPreset) pendingPreset.current = undefined;
      }
      for (const [pageId, text] of [...pendingTexts.current]) {
        const page = pagesRef.current.find((current) => current.id === pageId);
        if (!page || pendingTexts.current.get(pageId) !== text) continue;
        const savedPage = await sendDocumentCommand(functions, {
          kind: "save", documentId: id, pageId,
          blocks: buildPageContent(page.content, text).blocks,
          expectedUpdatedAt: page.updatedAt,
        });
        replacePages((current) => current.map((item) => item.id === pageId ? { ...savedPage, position: item.position } : item));
        if (pendingTexts.current.get(pageId) === text) pendingTexts.current.delete(pageId);
      }
      const clean = !pendingTexts.current.size && pendingTitle.current === undefined && pendingPreset.current === undefined;
      setSaveStatus(clean ? "saved" : "unsaved");
      return clean;
    };
    inFlight.current = flush().catch((error: { kind?: string }) => {
      setSaveStatus(error.kind === "network" ? "offline" : "error");
      return false;
    }).finally(() => { inFlight.current = null; });
    return inFlight.current;
  }, [id]);

  const scheduleSave = useCallback(() => {
    setSaveStatus("unsaved");
    if (timer.current !== undefined) clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      const activeSave = inFlight.current;
      if (activeSave) await activeSave;
      await savePending();
    }, 1800);
  }, [savePending]);

  useEffect(() => {
    let current = true;
    if (timer.current !== undefined) clearTimeout(timer.current);
    pendingTexts.current.clear();
    pendingTitle.current = undefined;
    pendingPreset.current = undefined;
    setLoading(true);
    setLoadError(undefined);
    setPageIndex(0);
    if (authLoading) return;
    if (!user) {
      setLoadError("Sign in to edit this document.");
      setLoading(false);
      return;
    }

    async function load() {
      try {
        const { db, functions } = mobileFirebase();
        const [document, pages] = await Promise.all([readDocument(db, id), listDocumentPages(db, id)]);
        if (document.ownerId !== user?.id && document.collaborators?.[user?.id ?? ""] !== "editor") {
          throw new Error("You cannot edit this document.");
        }
        if (!current) return;
        const firstPage = pages.length ? undefined : await sendDocumentCommand(functions, { kind: "append", documentId: id });
        if (!current) return;
        const editorPages = firstPage ? [firstPage] : pages;
        setDoc(document);
        setTitle(document.title);
        setPreset(document.typographyPreset);
        setContentState(document.contentState);
        replacePages(() => editorPages);
        setEditedTexts(Object.fromEntries(editorPages.map((page) => [page.id, getPageText(page.content)])));
        setSaveStatus("saved");
      } catch {
        if (current) setLoadError("Couldn't open this document for editing.");
      } finally {
        if (current) setLoading(false);
      }
    }

    void load();
    return () => {
      current = false;
      if (timer.current !== undefined) clearTimeout(timer.current);
    };
  }, [id, user?.id, authLoading]);

  const currentPage = pages[pageIndex] ?? null;
  const currentText = currentPage ? (editedTexts[currentPage.id] ?? "") : "";
  const wordCount = countWords(pages.map((page) => editedTexts[page.id] ?? ""));

  const handleTextChange = useCallback((text: string) => {
    const page = pagesRef.current[pageIndex];
    if (!page) return;
    pendingTexts.current.set(page.id, text);
    setEditedTexts((previous) => ({ ...previous, [page.id]: text }));
    scheduleSave();
  }, [pageIndex, scheduleSave]);

  function handleTitleChange(text: string) {
    setTitle(text);
    pendingTitle.current = text;
    scheduleSave();
  }

  function handlePresetChange(preset: Preset) {
    setPreset(preset);
    pendingPreset.current = preset;
    scheduleSave();
  }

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
      .select("id")
      .single()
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

  const openRoute = useCallback(async (route: "back" | "preview") => {
    if (isGoingBackRef.current) return;
    isGoingBackRef.current = true;
    if (timer.current !== undefined) clearTimeout(timer.current);
    try {
      const activeSave = inFlight.current;
      if (activeSave) await activeSave;
      if (!await savePending()) {
        Alert.alert("Changes not saved", "Check the save status and try again.");
        return;
      }
      if (route === "preview") router.push(`/canvas-preview/${id}`);
      else router.back();
    } finally {
      isGoingBackRef.current = false;
    }
  }, [id, router, savePending]);

  useFocusEffect(useCallback(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      if (!pendingTexts.current.size && pendingTitle.current === undefined && pendingPreset.current === undefined && !inFlight.current) {
        return false;
      }
      void openRoute("back");
      return true;
    });
    return () => subscription.remove();
  }, [openRoute]));

  async function addPage() {
    if (isAddingPageRef.current) return;
    isAddingPageRef.current = true;
    try {
      const page = await sendDocumentCommand(mobileFirebase().functions, { kind: "append", documentId: id });
      replacePages((current) => [...current, page]);
      setEditedTexts((previous) => ({ ...previous, [page.id]: "" }));
      setPageIndex(pagesRef.current.length - 1);
    } catch {
      Alert.alert("Error", "Couldn't add page. Please try again.");
    } finally {
      isAddingPageRef.current = false;
    }
  }

  function deletePage() {
    const page = currentPage;
    if (!page || pages.length <= 1) return;
    Alert.alert("Delete page?", "The page will be permanently deleted.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          try {
            await sendDocumentCommand(mobileFirebase().functions, { kind: "deletePage", documentId: id, pageId: page.id });
            pendingTexts.current.delete(page.id);
            replacePages((current) => current.filter((item) => item.id !== page.id).map((item, position) => ({ ...item, position })));
            setEditedTexts((previous) => {
              const { [page.id]: removed, ...remaining } = previous;
              return remaining;
            });
            setPageIndex((index) => Math.min(index, pagesRef.current.length - 1));
            void savePending();
          } catch {
            Alert.alert("Error", "Couldn't delete the page. Please try again.");
          }
        },
      },
    ]);
  }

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

  if (loadError || !doc) {
    return (
      <SafeAreaView className="flex-1 bg-ink items-center justify-center px-6">
        <Text className="text-paper text-center">{loadError ?? "Document unavailable."}</Text>
        <Pressable className="mt-4" onPress={() => router.back()}>
          <Text className="text-muted">Go back</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  const fontSize   = PRESET_FONT_SIZE[preset];
  const lineHeight = PRESET_LINE_HEIGHT[preset];

  // Fix 9: collapse dots to "N / M" text for documents with many pages so
  // the bottom bar doesn't overflow on narrow screens.
  const USE_DOTS = pages.length <= 7;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#14110F" }} edges={["top"]}>
      <Stack.Screen options={{ gestureEnabled: saveStatus === "saved" }} />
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
            onPress={() => void openRoute("back")}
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
              color:    saveStatus === "saved" ? "#8A8275" : "#D4A24C",
            }}
          >
            {SAVE_LABEL[saveStatus]}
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
            onPress={() => void openRoute("preview")}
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
