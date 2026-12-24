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
  AppState,
  BackHandler,
  ScrollView,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { fonts, palette, typeScale } from "@manifest/config/tokens";

import { useAuth } from "@/lib/auth-context";
import { buildPageContent, getPageText, readTextDrafts, textDraftStatus, writeTextDrafts, type TextDraft } from "@/lib/editor-drafts";
import { mobileNeonEditor } from "@/lib/neon-editor";
import { changeMobilePublication, type MobilePublicationCommand, type NeonPublication } from "@/lib/publication";
import { PublicationSheet } from "@/components/editor/PublicationSheet";
import { SharingSheet } from "@/components/editor/SharingSheet";
import { FlowPageNotice } from "@/components/editor/FlowPageNotice";
import { readOnlyFlowPage } from "@/lib/flow-page";
import { openMobileEditing } from "@/lib/sharing";
import { DbError } from "@manifest/db";
import type { CanvasContent, Document, Page, TypographyPreset as Preset } from "@manifest/types";

const ui = palette.dark;

// Documents open and save through the Neon editor (ADR-008). FEAT-028 opens
// individual canvas blocks only after pending text saves have completed.

type SaveStatus = "saved" | "saving" | "unsaved" | "offline" | "error" | "conflict";

const SAVE_LABEL: Record<SaveStatus, string> = {
  saved: "Saved",
  saving: "Saving…",
  unsaved: "Unsaved",
  offline: "Offline",
  error: "Save failed",
  conflict: "Save conflict",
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

/** Count total words across an array of plain-text strings */
function countWords(texts: string[]): number {
  return texts.join(" ").split(/\s+/).filter(Boolean).length;
}

// ─────────────────────────────────────────────────────────────────────────────
// Screen
// ─────────────────────────────────────────────────────────────────────────────

export default function MobileEditorScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user, loading: authLoading } = useAuth();
  return <Editor key={JSON.stringify([user?.id, id])} id={id} uid={user?.id} authLoading={authLoading} />;
}

function Editor({ id, uid, authLoading }: { id: string; uid: string | undefined; authLoading: boolean }) {
  const router = useRouter();

  // ── Document meta ──────────────────────────────────────────────────────────
  const [doc,          setDoc]          = useState<Document | null>(null);
  const [title,        setTitle]        = useState("Untitled");
  const [preset,       setPreset]       = useState<Preset>("novel");

  // ── Pages ──────────────────────────────────────────────────────────────────
  const [pages,       setPages]       = useState<Page[]>([]);
  const [pageIndex,   setPageIndex]   = useState(0);
  const [editedTexts, setEditedTexts] = useState<Record<string, string>>({});

  // ── UI states ──────────────────────────────────────────────────────────────
  const [loading,        setLoading]        = useState(true);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("saved");
  const [loadError, setLoadError] = useState<string>();
  const [changingPages, setChangingPages] = useState(false);
  const [canvasOpening, setCanvasOpening] = useState(false);
  const [publicationOpen, setPublicationOpen] = useState(false);
  const [sharingOpen, setSharingOpen] = useState(false);
  const [publicationBusy, setPublicationBusy] = useState(false);
  const [publicationError, setPublicationError] = useState<string>();
  const publicationLock = useRef(false);
  const returningFromCanvas = useRef(false);
  const pagesRef = useRef<Page[]>([]);
  const pendingTexts = useRef(new Map<string, TextDraft>());
  const conflicts = useRef(new Set<string>());
  const [hasConflicts, setHasConflicts] = useState(false);
  const draftWrite = useRef<Promise<boolean>>(Promise.resolve(false));
  const mounted = useRef(false);
  const pendingTitle = useRef<string | undefined>(undefined);
  const pendingPreset = useRef<Preset | undefined>(undefined);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const inFlight = useRef<Promise<boolean> | null>(null);
  const changingPagesRef = useRef(false);
  const isGoingBackRef = useRef(false);

  function replacePages(change: (pages: Page[]) => Page[]) {
    pagesRef.current = change(pagesRef.current);
    setPages(pagesRef.current);
  }

  const persistDrafts = useCallback(() => {
    if (!uid) return;
    draftWrite.current = writeTextDrafts(AsyncStorage, "neon:" + uid, id, [...pendingTexts.current.values()]).then(
      () => true,
      () => false,
    );
  }, [id, uid]);

  const savePending = useCallback((): Promise<boolean> => {
    if (inFlight.current) return inFlight.current;
    const flush = async () => {
      if (!pendingTexts.current.size && pendingTitle.current === undefined && pendingPreset.current === undefined) {
        if (mounted.current) setSaveStatus("saved");
        return true;
      }
      if (!mounted.current || !uid) return false;
      const canSavePage = [...pendingTexts.current.keys()].some((pageId) => !conflicts.current.has(pageId));
      if (!canSavePage && pendingTitle.current === undefined && pendingPreset.current === undefined) {
        setSaveStatus("conflict");
        return false;
      }
      setSaveStatus("saving");
      const nextTitle = pendingTitle.current;
      const nextPreset = pendingPreset.current;

      let metadataFailure: PromiseRejectedResult | undefined;
      if (nextTitle !== undefined || nextPreset !== undefined) {
        const [renamed, typography] = await Promise.allSettled([
          nextTitle === undefined ? undefined : mobileNeonEditor({ kind: "rename", documentId: id, title: nextTitle }),
          nextPreset === undefined ? undefined : mobileNeonEditor({ kind: "typography", documentId: id, typographyPreset: nextPreset }),
        ]);
        if (!mounted.current) return false;
        if (renamed.status === "rejected") metadataFailure = renamed;
        else if (renamed.value && pendingTitle.current === nextTitle) {
          pendingTitle.current = undefined;
          setTitle(renamed.value.title);
        }
        if (typography.status === "rejected") metadataFailure ??= typography;
        else if (typography.value && pendingPreset.current === nextPreset) {
          pendingPreset.current = undefined;
          setPreset(typography.value.typographyPreset);
        }
      }
      for (const [pageId, draft] of [...pendingTexts.current]) {
        const page = pagesRef.current.find((current) => current.id === pageId);
        if (!mounted.current) return false;
        if (!page || conflicts.current.has(pageId) || pendingTexts.current.get(pageId) !== draft) continue;
        let savedPage: Page;
        try {
          savedPage = await mobileNeonEditor({
            kind: "save", documentId: id, pageId,
            blocks: buildPageContent(page.content, draft.text).blocks,
            expectedUpdatedAt: draft.baseUpdatedAt,
            timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          });
        } catch (error) {
          if (!mounted.current) return false;
          const { kind } = DbError.from(error);
          if (kind !== "conflict" && kind !== "not-found") throw error;
          if (!pendingTexts.current.has(pageId)) continue;
          conflicts.current.add(pageId);
          setHasConflicts(true);
          continue;
        }
        if (!mounted.current) return false;
        replacePages((current) => current.map((item) => item.id === pageId ? { ...savedPage, position: item.position } : item));
        const latest = pendingTexts.current.get(pageId);
        if (latest && textDraftStatus(latest, savedPage) !== "saved" && latest !== draft) {
          pendingTexts.current.set(pageId, { ...latest, baseUpdatedAt: savedPage.updatedAt });
        } else {
          pendingTexts.current.delete(pageId);
        }
        persistDrafts();
      }
      if (metadataFailure) throw metadataFailure.reason;
      const clean = !pendingTexts.current.size && pendingTitle.current === undefined && pendingPreset.current === undefined;
      const onlyConflicts = ![...pendingTexts.current.keys()].some((pageId) => !conflicts.current.has(pageId));
      setSaveStatus(clean ? "saved" : onlyConflicts && conflicts.current.size ? "conflict" : "unsaved");
      return clean;
    };
    inFlight.current = flush().catch((error: unknown) => {
      if (mounted.current) setSaveStatus(DbError.from(error).kind === "network" ? "offline" : "error");
      return false;
    }).finally(() => { inFlight.current = null; });
    return inFlight.current;
  }, [id, uid, persistDrafts]);

  const scheduleSave = useCallback(() => {
    setSaveStatus("unsaved");
    if (timer.current !== undefined) clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      const activeSave = inFlight.current;
      if (activeSave) await activeSave;
      await savePending();
    }, 1800);
  }, [savePending]);

  function applyPublication(publication: NeonPublication) {
    setDoc(current => current && ({ ...current, contentState: publication.contentState,
      draftToken: publication.draftToken ?? undefined, publishedAt: publication.publishedAt ?? undefined,
      scheduledPublishAt: publication.scheduledPublishAt ?? undefined }));
  }

  async function flushWriting() {
    if (timer.current !== undefined) clearTimeout(timer.current);
    // An active save may have captured an earlier edit; flush the remainder too.
    if (inFlight.current) await inFlight.current;
    return mounted.current && await savePending();
  }

  async function refreshPublication() {
    if (publicationLock.current || isGoingBackRef.current || changingPagesRef.current) return;
    publicationLock.current = true;
    setPublicationBusy(true);
    setPublicationError(undefined);
    try {
      const { document } = await mobileNeonEditor({ kind: "open", documentId: id });
      if (document.ownerId !== uid) throw new Error("Only the author can manage publication.");
      if (mounted.current) applyPublication({ contentState: document.contentState, draftToken: document.draftToken ?? null,
        publishedAt: document.publishedAt ?? null, scheduledPublishAt: document.scheduledPublishAt ?? null });
    } catch {
      if (mounted.current) setPublicationError("Couldn't check publication. Retry before making changes. Your writing is kept.");
    } finally {
      publicationLock.current = false;
      if (mounted.current) setPublicationBusy(false);
    }
  }

  async function changePublication(command: MobilePublicationCommand) {
    if (!uid || doc?.ownerId !== uid) throw new DbError("Only the author can manage publication.", "forbidden");
    if (publicationLock.current) throw new Error("A publication request is already in progress.");
    publicationLock.current = true;
    setPublicationBusy(true);
    if (timer.current !== undefined) clearTimeout(timer.current);
    try {
      const result = await changeMobilePublication(command, {
        flush: flushWriting,
        send: mobileNeonEditor,
      });
      if (mounted.current) applyPublication(result);
    } finally {
      publicationLock.current = false;
      if (mounted.current) setPublicationBusy(false);
    }
  }

  useEffect(() => {
    let current = true;
    mounted.current = true;
    if (authLoading) return;
    if (!uid) {
      setLoadError("Sign in to edit this document.");
      setLoading(false);
      return;
    }
    const viewer = uid;

    async function load() {
      try {
        const { document, pages: editorPages } = await openMobileEditing(id, viewer, {
          open: () => mobileNeonEditor({ kind: "open", documentId: id }),
          shared: () => mobileNeonEditor({ kind: "shared" }),
        });
        if (!current) return;
        const texts = Object.fromEntries(editorPages.map((page) => [page.id, getPageText(page.content)]));
        try {
          const drafts = await readTextDrafts(AsyncStorage, "neon:" + viewer, id);
          if (!current) return;
          let acknowledged = false;
          for (const draft of drafts) {
            const page = editorPages.find((item) => item.id === draft.id);
            const status = textDraftStatus(draft, page);
            if (status === "saved") {
              acknowledged = true;
              continue;
            }
            pendingTexts.current.set(draft.id, draft);
            if (status === "conflict") conflicts.current.add(draft.id);
            if (page) texts[draft.id] = draft.text;
          }
          if (acknowledged) persistDrafts();
          else if (pendingTexts.current.size) draftWrite.current = Promise.resolve(true);
        } catch (error) {
          console.error("Unable to read mobile draft storage", error);
        }
        if (!current) return;
        setDoc(document);
        setTitle(document.title);
        setPreset(document.typographyPreset);
        replacePages(() => editorPages);
        setEditedTexts(texts);
        setHasConflicts(conflicts.current.size > 0);
        if (pendingTexts.current.size) void savePending();
        else setSaveStatus("saved");
      } catch {
        if (current) setLoadError("Couldn't open this document for editing.");
      } finally {
        if (current) setLoading(false);
      }
    }

    void load();
    return () => {
      current = false;
      mounted.current = false;
      if (timer.current !== undefined) clearTimeout(timer.current);
    };
  }, [id, uid, authLoading, persistDrafts, savePending]);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void savePending();
    });
    return () => subscription.remove();
  }, [savePending]);

  const currentPage = pages[pageIndex] ?? null;
  const currentPageId = currentPage?.id;
  const currentText = currentPage ? (editedTexts[currentPage.id] ?? "") : "";
  // FEAT-048: a page holding flow content is read-only on mobile until FEAT-047.
  const flowPage = currentPage ? readOnlyFlowPage(currentPage.content) : null;
  const wordCount = countWords(pages.map((page) => editedTexts[page.id] ?? ""));

  const handleTextChange = useCallback((text: string) => {
    if (isGoingBackRef.current) return;
    const page = pagesRef.current.find(({ id: pageId }) => pageId === currentPageId);
    if (!page) return;
    const existing = pendingTexts.current.get(page.id);
    pendingTexts.current.set(page.id, { id: page.id, text, baseUpdatedAt: existing?.baseUpdatedAt ?? page.updatedAt });
    persistDrafts();
    setEditedTexts((previous) => ({ ...previous, [page.id]: text }));
    scheduleSave();
  }, [currentPageId, persistDrafts, scheduleSave]);

  function handleTitleChange(text: string) {
    if (isGoingBackRef.current) return;
    setTitle(text);
    pendingTitle.current = text;
    scheduleSave();
  }

  function handlePresetChange(preset: Preset) {
    if (isGoingBackRef.current) return;
    setPreset(preset);
    pendingPreset.current = preset;
    scheduleSave();
  }

  async function openCanvas() {
    if (isGoingBackRef.current || changingPagesRef.current) return;
    isGoingBackRef.current = true;
    setCanvasOpening(true);
    if (timer.current !== undefined) clearTimeout(timer.current);
    let opened = false;
    try {
      if (inFlight.current) await inFlight.current;
      if (!mounted.current) return;
      if (!await savePending()) { Alert.alert("Changes not saved", "Save your text changes before opening the canvas."); return; }
      await draftWrite.current;
      if (!mounted.current) return;
      returningFromCanvas.current = true;
      opened = true;
      router.push({ pathname: "/canvas-preview/[id]", params: { id, pageId: currentPageId } });
    } finally {
      if (!opened) { isGoingBackRef.current = false; if (mounted.current) setCanvasOpening(false); }
    }
  }

  useFocusEffect(useCallback(() => {
    if (!returningFromCanvas.current) return;
    returningFromCanvas.current = false;
    let current = true;
    void (async () => {
      try {
        if (!uid) throw new Error("Sign in to edit this document.");
        const opened = await openMobileEditing(id, uid, {
          open: () => mobileNeonEditor({ kind: "open", documentId: id }),
          shared: () => mobileNeonEditor({ kind: "shared" }),
        });
        if (!current || !mounted.current) return;
        const selectedId = pagesRef.current[pageIndex]?.id;
        setDoc(opened.document);
        setTitle(opened.document.title);
        setPreset(opened.document.typographyPreset);
        replacePages(() => opened.pages);
        setEditedTexts(Object.fromEntries(opened.pages.map(page => [page.id, getPageText(page.content)])));
        setPageIndex(Math.max(0, opened.pages.findIndex(page => page.id === selectedId)));
        setSaveStatus("saved");
      } catch { if (current && mounted.current) setLoadError("Couldn't refresh the document after canvas editing. Reopen it before writing."); }
      finally { if (current && mounted.current) { isGoingBackRef.current = false; setCanvasOpening(false); } }
    })();
    return () => { current = false; };
  }, [id, uid, pageIndex]));

  const openRoute = useCallback(async (route: "back") => {
    if (isGoingBackRef.current) return;
    isGoingBackRef.current = true;
    if (timer.current !== undefined) clearTimeout(timer.current);
    try {
      const activeSave = inFlight.current;
      if (activeSave) await activeSave;
      if (!mounted.current) return;
      const saved = await savePending();
      if (!mounted.current) return;
      if (!saved) {
        const persisted = draftWrite.current;
        const savedLocally = await persisted;
        if (!mounted.current) return;
        if (savedLocally && persisted === draftWrite.current && pendingTitle.current === undefined && pendingPreset.current === undefined) {
          router.back();
          return;
        }
        Alert.alert("Changes not saved", "Check the save status and try again.");
        return;
      }
      router.back();
    } finally {
      isGoingBackRef.current = false;
    }
  }, [router, savePending]);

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
    if (changingPagesRef.current) return;
    changingPagesRef.current = true;
    setChangingPages(true);
    try {
      const page = await mobileNeonEditor({ kind: "append", documentId: id });
      if (!mounted.current) return;
      replacePages((current) => [...current, page]);
      setEditedTexts((previous) => ({ ...previous, [page.id]: "" }));
      setPageIndex(pagesRef.current.length - 1);
    } catch {
      if (mounted.current) Alert.alert("Error", "Couldn't add page. Please try again.");
    } finally {
      changingPagesRef.current = false;
      if (mounted.current) setChangingPages(false);
    }
  }

  async function movePage(direction: -1 | 1) {
    if (changingPagesRef.current || !currentPageId) return;
    const pageIds = pagesRef.current.map(({ id: pageId }) => pageId);
    const from = pageIds.indexOf(currentPageId);
    const to = from + direction;
    if (from < 0 || to < 0 || to >= pageIds.length) return;
    pageIds.splice(from, 1);
    pageIds.splice(to, 0, currentPageId);
    changingPagesRef.current = true;
    setChangingPages(true);

    try {
      const result = await mobileNeonEditor({ kind: "reorder", documentId: id, pageIds });
      if (!mounted.current) return;
      const previous = pagesRef.current;
      const localPages = new Map(previous.map((page) => [page.id, page]));
      // Use positions from the response while retaining local edits and current revisions.
      const reordered = result.pages.map(({ id: pageId, position }) => ({ ...localPages.get(pageId)!, position }));
      replacePages(() => reordered);
      setPageIndex((index) => Math.max(0, reordered.findIndex(({ id: pageId }) => pageId === previous[index]?.id)));
    } catch (error) {
      if (mounted.current) {
        Alert.alert("Couldn't move page", error instanceof DbError && error.kind === "conflict" ? error.message : "Please try again.");
      }
    } finally {
      changingPagesRef.current = false;
      if (mounted.current) setChangingPages(false);
    }
  }

  function deletePage() {
    const page = currentPage;
    if (!page || pages.length <= 1 || changingPagesRef.current) return;
    Alert.alert("Delete page?", "The page will be permanently deleted.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          if (changingPagesRef.current) return;
          changingPagesRef.current = true;
          setChangingPages(true);
          try {
            const latest = pagesRef.current.find(({ id: pageId }) => pageId === page.id);
            if (!latest) return;
            const { pages: remaining } = await mobileNeonEditor({
              kind: "deletePage", documentId: id, pageId: page.id, expectedUpdatedAt: latest.updatedAt,
            });
            if (!mounted.current) return;
            pendingTexts.current.delete(page.id);
            conflicts.current.delete(page.id);
            setHasConflicts(conflicts.current.size > 0);
            persistDrafts();
            const previousPages = pagesRef.current;
            const localPages = new Map(previousPages.map((item) => [item.id, item]));
            const nextPages = remaining.map((item) => ({ ...(localPages.get(item.id) ?? item), position: item.position }));
            replacePages(() => nextPages);
            setEditedTexts((previous) => {
              const { [page.id]: removed, ...surviving } = previous;
              for (const item of nextPages) surviving[item.id] ??= getPageText(item.content);
              return surviving;
            });
            setPageIndex((index) => {
              const activeIndex = nextPages.findIndex((item) => item.id === previousPages[index]?.id);
              return activeIndex < 0 ? Math.min(index, nextPages.length - 1) : activeIndex;
            });
            const activeSave = inFlight.current;
            if (activeSave) await activeSave;
            if (mounted.current) void savePending();
          } catch (error) {
            if (mounted.current) {
              const message = error instanceof DbError && error.kind === "conflict"
                ? error.message
                : "Couldn't delete the page. Please try again.";
              Alert.alert("Error", message);
            }
          } finally {
            changingPagesRef.current = false;
            if (mounted.current) setChangingPages(false);
          }
        },
      },
    ]);
  }

  // ── Render ────────────────────────────────────────────────────────────────

  if (loading) {
    return (
      <SafeAreaView
        style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: ui.bg }}
        edges={["top"]}
      >
        <ActivityIndicator color={ui.accent} size="large" />
      </SafeAreaView>
    );
  }

  if (loadError || !doc) {
    return (
      <SafeAreaView className="flex-1 bg-canvas items-center justify-center px-6">
        <Text className="font-display text-[22px] text-content text-center">{loadError ?? "Document unavailable."}</Text>
        <Pressable className="mt-4 min-h-touch justify-center px-4" accessibilityRole="button" onPress={() => router.back()}>
          <Text className="font-sans-medium text-[15px] text-gold-text">Go back</Text>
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
    <SafeAreaView style={{ flex: 1, backgroundColor: ui.bg }} edges={["top"]}>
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
            borderBottomColor: ui.border,
            gap: 8,
          }}
        >
          {/* Back — flushes pending saves first (Fix 2) */}
          <Pressable
            onPress={() => void openRoute("back")}
            hitSlop={10}
            style={{ padding: 4, marginLeft: -4 }}
          >
            <Text style={{ color: ui.textMuted, fontSize: 20, lineHeight: 20 }}>←</Text>
          </Pressable>

          {/* Format chip */}
          <View
            style={{
              paddingHorizontal: 8,
              paddingVertical:   3,
              backgroundColor:   ui.surface,
              borderRadius:      99,
              borderWidth:       0.5,
              borderColor:       ui.border,
            }}
          >
            <Text
              style={{
                color:         ui.textMuted,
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
            editable={!canvasOpening && !publicationOpen && !sharingOpen}
            onChangeText={handleTitleChange}
            accessibilityLabel="Document title"
            selectionColor={ui.accent}
            cursorColor={ui.accent}
            placeholder="Untitled"
            placeholderTextColor={ui.textMuted}
            maxLength={120}
            style={{
              flex:       1,
              color:      ui.text,
              fontSize:   17,
              fontFamily: fonts.display,
            }}
          />

          {/* Save status */}
          <Pressable
            accessibilityRole={saveStatus === "offline" || saveStatus === "error" ? "button" : undefined}
            accessibilityLabel={saveStatus === "offline" || saveStatus === "error" ? `${SAVE_LABEL[saveStatus]}. Retry save` : undefined}
            disabled={saveStatus !== "offline" && saveStatus !== "error"}
            onPress={() => void savePending()}
          >
            <Text style={{ fontSize: 11, color: saveStatus === "saved" ? ui.textMuted : ui.accent }}>
              {saveStatus === "offline" || saveStatus === "error" ? "Retry save" : SAVE_LABEL[saveStatus]}
            </Text>
          </Pressable>

        </View>

        {doc.ownerId === uid && <Pressable accessibilityRole="button" accessibilityLabel="Publication controls" disabled={canvasOpening || changingPages || publicationBusy}
          accessibilityState={{ disabled: canvasOpening || changingPages || publicationBusy }}
          onPress={() => { setPublicationOpen(true); void refreshPublication(); }}
          style={{ minHeight: 44, paddingHorizontal: 20, justifyContent: "center", borderBottomWidth: 0.5, borderColor: ui.border }}>
          <Text style={{ color: ui.accent, fontFamily: fonts.sansMedium }}>Publication · {doc.contentState}</Text>
        </Pressable>}

        {doc.ownerId === uid && <Pressable accessibilityRole="button" accessibilityLabel="Sharing controls" disabled={canvasOpening || changingPages || publicationBusy}
          accessibilityState={{ disabled: canvasOpening || changingPages || publicationBusy }}
          onPress={() => { if (!isGoingBackRef.current && !changingPagesRef.current && !publicationLock.current) setSharingOpen(true); }}
          style={{ minHeight: 44, paddingHorizontal: 20, justifyContent: "center", borderBottomWidth: 0.5, borderColor: ui.border }}>
          <Text style={{ color: ui.accent, fontFamily: fonts.sansMedium }}>Draft link and collaborators</Text>
        </Pressable>}

        {hasConflicts && (
          <Text accessibilityLiveRegion="polite" style={{ color: ui.accent, fontSize: 12, padding: 12 }}>
            {currentPage && conflicts.current.has(currentPage.id)
              ? "This page changed on the server. You can copy your draft from the editor."
              : "A page changed on the server. The conflicting draft is kept on this device."}
          </Text>
        )}

        <Pressable accessibilityRole="button" accessibilityLabel="Edit canvas" disabled={canvasOpening || changingPages}
          accessibilityState={{ disabled: canvasOpening || changingPages }} onPress={() => void openCanvas()}
          style={{ minHeight: 44, paddingHorizontal: 20, justifyContent: "center", borderBottomWidth: 0.5, borderColor: ui.border }}>
          <Text style={{ color: ui.accent, fontFamily: fonts.sansMedium }}>{canvasOpening ? "Opening canvas…" : "Edit canvas"}</Text>
        </Pressable>

        {/* ── Typography preset strip ──────────────────────────────────────── */}
        <View
          style={{
            flexDirection:     "row",
            paddingHorizontal: 16,
            paddingVertical:   8,
            borderBottomWidth: 0.5,
            borderBottomColor: ui.border,
            gap: 6,
          }}
        >
          {PRESETS.map((p) => (
            <Pressable
              key={p.id}
              accessibilityRole="button"
              accessibilityLabel={p.label}
              accessibilityState={{ selected: preset === p.id }}
              onPress={() => handlePresetChange(p.id)}
              style={{
                paddingHorizontal: 12,
                paddingVertical:   5,
                borderRadius:      8,
                backgroundColor:   preset === p.id ? ui.accent : ui.surface,
                borderWidth:       0.5,
                borderColor:       preset === p.id ? ui.accent : ui.border,
              }}
            >
              <Text
                style={{
                  color:      preset === p.id ? ui.bg : ui.textMuted,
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
          {flowPage ? (
            <View style={{ paddingHorizontal: 24, paddingTop: 32, paddingBottom: 24 }}>
              <FlowPageNotice paragraphs={flowPage.paragraphs} fontSize={fontSize} />
            </View>
          ) : <TextInput
            value={currentText}
            editable={!canvasOpening && !publicationOpen && !sharingOpen}
            onChangeText={handleTextChange}
            selectionColor={ui.accent}
            cursorColor={ui.accent}
            placeholder={pageIndex === 0 ? "Begin writing…" : `Page ${pageIndex + 1}`}
            placeholderTextColor={ui.textMuted}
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
              color:             ui.text,
              fontSize:          fontSize,
              lineHeight:        fontSize * lineHeight,
              fontFamily:        typeScale[preset].body.fontFamily,
            }}
          />}

          {/* ── Non-text block indicators ─────────────────────────────────── */}
          {(() => {
            const nonText = currentPage ? getNonTextBlocks(currentPage.content) : [];
            if (nonText.length === 0) return null;
            return (
              <View style={{ paddingHorizontal: 24, paddingBottom: 32, gap: 6 }}>
                <Text
                  style={{
                    fontSize:      9,
                    fontFamily:    fonts.mono,
                    color:         ui.borderStrong,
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
                      backgroundColor: ui.surface,
                      borderWidth:     0.5,
                      borderColor:    ui.border,
                    }}
                  >
                    <Text style={{ fontSize: 14 }}>
                      {BLOCK_ICON[block.type] ?? "□"}
                    </Text>
                    <Text
                      style={{
                        fontSize:   12,
                        color:      ui.textMuted,
                        fontFamily: fonts.mono,
                        flex:       1,
                      }}
                    >
                      {BLOCK_LABEL[block.type] ?? block.type} block
                    </Text>
                    <Text
                      style={{
                        fontSize:      9,
                        color:         ui.borderStrong,
                        fontFamily:    fonts.mono,
                        letterSpacing: 0.5,
                        textTransform: "uppercase",
                      }}
                    >
                      {block.type === "image" ? "preview" : "canvas"}
                    </Text>
                  </View>
                ))}
              </View>
            );
          })()}
        </ScrollView>

        {pages.length > 1 && (
          <View style={{ flexDirection: "row", justifyContent: "center", gap: 12, borderTopWidth: 0.5, borderTopColor: ui.border, backgroundColor: ui.bg }}>
            {([-1, 1] as const).map((direction) => {
              const disabled = changingPages || pageIndex + direction < 0 || pageIndex + direction >= pages.length;
              return (
                <Pressable
                  key={direction}
                  accessibilityRole="button"
                  accessibilityLabel={direction === -1 ? "Move page earlier" : "Move page later"}
                  accessibilityState={{ disabled }}
                  disabled={disabled}
                  onPress={() => void movePage(direction)}
                  style={{ paddingHorizontal: 12, height: 44, justifyContent: "center" }}
                >
                  <Text style={{ color: disabled ? ui.textMuted : ui.accent, fontSize: 13 }}>
                    {direction === -1 ? "Move earlier" : "Move later"}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        )}

        {/* ── Bottom bar ───────────────────────────────────────────────────── */}
        <View
          style={{
            flexDirection:     "row",
            alignItems:        "center",
            justifyContent:    "space-between",
            paddingHorizontal: 16,
            paddingVertical:   10,
            borderTopWidth:    0.5,
            borderTopColor:    ui.border,
            backgroundColor:   ui.bg,
          }}
        >
          {/* Word count */}
          <Text style={{ color: ui.textMuted, fontSize: 11, minWidth: 60 }}>
            {wordCount} {wordCount === 1 ? "word" : "words"}
          </Text>

          {/* Page navigation — dots for ≤7 pages, "N / M" text for more (Fix 9) */}
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Previous page"
              onPress={() => setPageIndex((i) => Math.max(0, i - 1))}
              disabled={pageIndex === 0}
              hitSlop={10}
            >
              <Text style={{ color: pageIndex === 0 ? ui.borderStrong : ui.textMuted, fontSize: 16 }}>
                ←
              </Text>
            </Pressable>

            {USE_DOTS ? (
              <View style={{ flexDirection: "row", gap: 5, alignItems: "center" }}>
                {pages.map((page, i) => (
                  <Pressable
                    key={page.id}
                    accessibilityRole="button"
                    accessibilityLabel={`Page ${i + 1}`}
                    accessibilityState={{ selected: i === pageIndex }}
                    onPress={() => setPageIndex(i)}
                    hitSlop={6}
                  >
                    <View
                      style={{
                        width:           i === pageIndex ? 16 : 5,
                        height:          5,
                        borderRadius:    99,
                        backgroundColor: i === pageIndex ? ui.accent : ui.border,
                      }}
                    />
                  </Pressable>
                ))}
              </View>
            ) : (
              <Text style={{ color: ui.textMuted, fontSize: 12, minWidth: 40, textAlign: "center" }}>
                {pageIndex + 1} / {pages.length}
              </Text>
            )}

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Next page"
              onPress={() => setPageIndex((i) => Math.min(pages.length - 1, i + 1))}
              disabled={pageIndex === pages.length - 1}
              hitSlop={10}
            >
              <Text
                style={{
                  color:   pageIndex === pages.length - 1 ? ui.borderStrong : ui.textMuted,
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
              <Pressable accessibilityRole="button" accessibilityLabel="Delete page" onPress={deletePage}
                accessibilityState={{ disabled: changingPages }} disabled={changingPages} hitSlop={10}>
                <Text style={{ color: ui.textMuted, fontSize: 18, lineHeight: 18 }}>−</Text>
              </Pressable>
            )}
            <Pressable accessibilityRole="button" accessibilityLabel="Add page" disabled={changingPages}
              accessibilityState={{ disabled: changingPages }} onPress={() => void addPage()} hitSlop={10}>
              <Text style={{ color: ui.accent, fontSize: 13, fontWeight: "600" }}>
                + page
              </Text>
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
      {doc.ownerId === uid && <PublicationSheet visible={publicationOpen} documentId={id} busy={publicationBusy} refreshError={publicationError}
        publication={{ contentState: doc.contentState, draftToken: doc.draftToken ?? null,
          publishedAt: doc.publishedAt ?? null, scheduledPublishAt: doc.scheduledPublishAt ?? null }}
        onRefresh={refreshPublication} onChange={changePublication} onClose={() => { if (!publicationLock.current) setPublicationOpen(false); }} />}
      {uid && doc.ownerId === uid && <SharingSheet visible={sharingOpen} documentId={id} uid={uid} flush={flushWriting} onClose={() => setSharingOpen(false)} />}
    </SafeAreaView>
  );
}
