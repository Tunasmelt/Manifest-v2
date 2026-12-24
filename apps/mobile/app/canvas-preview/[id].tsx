import { useState, useEffect, useRef, useCallback } from "react";
import { View, Text, Pressable, ActivityIndicator, Alert, ScrollView, BackHandler, AppState } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useLocalSearchParams, useNavigation, useRouter } from "expo-router";
import { randomUUID } from "expo-crypto";
import { SafeAreaView } from "react-native-safe-area-context";
import { mobileNeonEditor } from "@/lib/neon-editor";
import { openMobileEditing } from "@/lib/sharing";
import { useAuth } from "@/lib/auth-context";
import { createCanvasPageEditor, canvasBlockText, updateCanvasBlock, type CanvasController, type CanvasPatch, type CanvasSnapshot } from "@/lib/canvas-editor";
import { plainToTipTap } from "@/lib/editor-drafts";
import { CanvasPreview } from "@/components/editor/canvas/CanvasPreview";
import { CanvasBlockSheet } from "@/components/editor/canvas/CanvasBlockSheet";
import { FlowPageNotice } from "@/components/editor/FlowPageNotice";
import { readOnlyFlowPage } from "@/lib/flow-page";
import type { CanvasBlock, Document, Page } from "@manifest/types";
import { fonts, palette } from "@manifest/config/tokens";

const ui = palette.dark;
const labels = { saved: "Saved", unsaved: "Unsaved", saving: "Saving…", error: "Save failed", conflict: "Save conflict" };
type EditableBlock = Exclude<CanvasBlock, { type: "image" }>;

export default function CanvasPreviewScreen() {
  const { id, pageId } = useLocalSearchParams<{ id: string; pageId?: string }>();
  const { user, loading } = useAuth();
  return <CanvasEditor key={JSON.stringify([user?.id, id])} id={id} initialPageId={pageId} uid={user?.id} authLoading={loading} />;
}

function CanvasEditor({ id, initialPageId, uid, authLoading }: { id: string; initialPageId: string | undefined; uid: string | undefined; authLoading: boolean }) {
  const router = useRouter();
  const navigation = useNavigation();
  const [doc, setDoc] = useState<Document | null>(null);
  const [pages, setPages] = useState<Page[]>([]);
  const [pageIndex, setPageIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const [snapshot, setSnapshot] = useState<CanvasSnapshot>();
  const [selected, setSelected] = useState<string>();
  const [busy, setBusy] = useState(false);
  const controllers = useRef(new Map<string, CanvasController>());
  const active = useRef<CanvasController>();
  const mounted = useRef(false);
  const moving = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>();

  const refresh = useCallback((editor = active.current) => {
    if (mounted.current && editor === active.current) setSnapshot(editor ? { ...editor.snapshot() } : undefined);
  }, []);

  const flush = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    const editor = active.current;
    if (!editor) return true;
    const saving = editor.flush();
    refresh(editor);
    const ok = await saving;
    refresh(editor);
    return ok;
  }, [refresh]);

  useEffect(() => {
    mounted.current = true;
    let current = true;
    if (authLoading) return;
    if (!uid) { setError("Sign in to edit this document."); setLoading(false); return; }
    void (async () => {
      try {
        const opened = await openMobileEditing(id, uid, {
          open: () => mobileNeonEditor({ kind: "open", documentId: id }),
          shared: () => mobileNeonEditor({ kind: "shared" }),
        });
        const map = new Map<string, CanvasController>();
        for (const page of opened.pages) {
          map.set(page.id, await createCanvasPageEditor({ storage: AsyncStorage, uid: "neon:" + uid, documentId: id, page,
            save: (blocks, expectedUpdatedAt) => mobileNeonEditor({ kind: "save", documentId: id, pageId: page.id, blocks, expectedUpdatedAt, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone }),
          }));
        }
        if (!current) return;
        const index = Math.max(0, opened.pages.findIndex(page => page.id === initialPageId));
        controllers.current = map;
        active.current = map.get(opened.pages[index]?.id ?? "");
        setDoc(opened.document);
        setPages(opened.pages);
        setPageIndex(index);
        refresh();
      } catch (failure) { if (current) setError(failure instanceof Error ? failure.message : "Couldn't open this canvas."); }
      finally { if (current) setLoading(false); }
    })();
    return () => { current = false; mounted.current = false; if (timer.current) clearTimeout(timer.current); };
  }, [id, uid, authLoading, initialPageId, refresh]);

  const move = useCallback(async (navigate: () => void) => {
    if (moving.current) return;
    moving.current = true;
    setBusy(true);
    try {
      if (!await flush()) {
        if (mounted.current) Alert.alert("Changes not saved", "Your draft is kept here. Retry saving or resolve the conflict before leaving this page.");
        return;
      }
      if (mounted.current) navigate();
    } finally { moving.current = false; if (mounted.current) setBusy(false); }
  }, [flush]);

  useEffect(() => {
    const back = BackHandler.addEventListener("hardwareBackPress", () => { void move(() => router.back()); return true; });
    const beforeRemove = navigation.addListener("beforeRemove", event => {
      if (!active.current || active.current.snapshot().status === "saved") return;
      event.preventDefault();
      void move(() => navigation.dispatch(event.data.action));
    });
    const app = AppState.addEventListener("change", state => { if (state !== "active") void flush(); });
    return () => { back.remove(); beforeRemove(); app.remove(); };
  }, [move, router, navigation, flush]);

  async function keepEdit(content: CanvasSnapshot["content"]) {
    const editor = active.current;
    if (!editor || moving.current) return;
    const keeping = editor.edit(content);
    refresh(editor);
    try {
      await keeping;
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => { if (mounted.current && active.current === editor) void flush(); }, 1200);
    } catch { /* The controller keeps the visible draft and reports storage failure. */ }
    finally { refresh(editor); }
  }

  function changeBlock(blockId: string, patch: CanvasPatch) {
    if (active.current) void keepEdit(updateCanvasBlock(active.current.snapshot().content, blockId, patch));
  }

  function addBlock(type: EditableBlock["type"]) {
    const content = active.current?.snapshot().content;
    if (!content || moving.current) return;
    const base = { id: randomUUID(), x: 8, y: Math.min(80, 8 + content.blocks.length * 18), width: 84, content: plainToTipTap("") };
    const block: EditableBlock = type === "text" ? { ...base, type, alignment: "left" } : type === "quote" ? { ...base, type, attribution: "" } : { ...base, type, color: "gold" };
    void keepEdit({ blocks: [...content.blocks, block] });
    setSelected(block.id);
  }

  function useSavedPage() {
    Alert.alert("Discard local canvas changes?", "This replaces this page's local draft with its latest saved version.", [
      { text: "Keep local draft", style: "cancel" },
      { text: "Use saved page", style: "destructive", onPress: async () => {
        const editor = active.current;
        if (!editor || moving.current) return;
        moving.current = true;
        setBusy(true);
        try {
          if (!uid) throw new Error("Sign in to edit this document.");
          const opened = await openMobileEditing(id, uid, {
            open: () => mobileNeonEditor({ kind: "open", documentId: id }),
            shared: () => mobileNeonEditor({ kind: "shared" }),
          });
          const latest = opened.pages.find(page => page.id === editor.snapshot().page.id);
          if (!latest) throw new Error("This page no longer exists. Your local draft is kept.");
          await editor.useServerPage(latest);
          refresh(editor);
        } catch (failure) { if (mounted.current) Alert.alert("Couldn't load saved page", failure instanceof Error ? failure.message : "Try again."); }
        finally { moving.current = false; if (mounted.current) setBusy(false); }
      } },
    ]);
  }

  if (loading) return <SafeAreaView style={{ flex: 1, backgroundColor: ui.bg, alignItems: "center", justifyContent: "center" }}><ActivityIndicator color={ui.accent} /></SafeAreaView>;
  if (error || !doc) return <SafeAreaView style={{ flex: 1, backgroundColor: ui.bg, padding: 24, justifyContent: "center" }}>
    <Text style={{ color: ui.text, fontFamily: fonts.serif, fontSize: 20 }}>{error ?? "Couldn't open this canvas."}</Text>
    <Action label="Go back" onPress={() => router.back()} />
  </SafeAreaView>;

  const blocks = snapshot?.content.blocks ?? [];
  // FEAT-048: flow pages are read-only here; their blocks are empty and saving them is refused.
  const flowPage = readOnlyFlowPage(pages[pageIndex]?.content);
  const block = blocks.find(item => item.id === selected && item.type !== "image") as EditableBlock | undefined;
  return <SafeAreaView style={{ flex: 1, backgroundColor: ui.bg }}>
    <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 16, gap: 10 }}>
      <Action label="Back" disabled={busy} onPress={() => void move(() => router.back())} />
      <Text numberOfLines={1} style={{ flex: 1, color: ui.text, fontFamily: fonts.display, fontSize: 18 }}>{doc.title}</Text>
      {!flowPage && <Action label={snapshot?.status === "error" ? "Retry save" : "Save canvas"} disabled={busy || snapshot?.status === "saving" || snapshot?.status === "conflict"} onPress={() => void flush()} />}
    </View>
    <Text accessibilityLiveRegion="polite" style={{ color: snapshot?.status === "saved" ? ui.textMuted : ui.accent, fontFamily: fonts.mono, fontSize: 12, paddingHorizontal: 20, paddingBottom: 12 }}>{snapshot ? labels[snapshot.status] : "No pages"}</Text>
    {snapshot?.error && <View style={{ paddingHorizontal: 20, paddingBottom: 12 }}>
      <Text style={{ color: ui.text, fontFamily: fonts.sans, lineHeight: 21 }}>{snapshot.error}</Text>
      {snapshot.status === "conflict" && <><Text style={{ color: ui.textMuted, fontFamily: fonts.sans, lineHeight: 21 }}>Open a block to copy your local text before discarding it.</Text><Action label="Use saved page" disabled={busy} onPress={useSavedPage} /></>}
    </View>}
    {snapshot?.status === "conflict" && !snapshot.error && <View style={{ paddingHorizontal: 20 }}><Text style={{ color: ui.textMuted }}>This page changed on the server. Your local draft is kept.</Text><Action label="Use saved page" disabled={busy} onPress={useSavedPage} /></View>}
    {flowPage ? <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24 }}><FlowPageNotice paragraphs={flowPage.paragraphs} /></ScrollView> : <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24, gap: 16 }} keyboardShouldPersistTaps="handled">
      <Text style={{ color: ui.textMuted, fontFamily: fonts.sans }}>Tap a block to edit its text.</Text>
      <CanvasPreview format={doc.format} blocks={blocks} typographyPreset={doc.typographyPreset} onBlockPress={busy ? undefined : setSelected} />
      {blocks.filter(item => item.type !== "image").map(item => <Action key={item.id} label={`Edit ${item.type} block: ${canvasBlockText(item) || "Empty block"}`} disabled={busy} onPress={() => setSelected(item.id)} />)}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{(["text", "quote", "highlight"] as const).map(type => <Action key={type} label={`Add ${type} block`} disabled={busy || !snapshot} onPress={() => addBlock(type)} />)}</View>
    </ScrollView>}
    <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 16, borderTopWidth: 1, borderColor: ui.border }}>
      <Action label="Previous page" disabled={busy || pageIndex === 0} onPress={() => void move(() => { const index = pageIndex - 1; active.current = controllers.current.get(pages[index]!.id); setPageIndex(index); refresh(); })} />
      <Text style={{ color: ui.textMuted, fontFamily: fonts.mono }}>{pageIndex + 1} / {pages.length}</Text>
      <Action label="Next page" disabled={busy || pageIndex >= pages.length - 1} onPress={() => void move(() => { const index = pageIndex + 1; active.current = controllers.current.get(pages[index]!.id); setPageIndex(index); refresh(); })} />
    </View>
    {block && !flowPage && <CanvasBlockSheet key={block.id} block={block} saveStatus={snapshot ? labels[snapshot.status] : ""} error={snapshot?.error} onChange={patch => changeBlock(block.id, patch)} onClose={() => setSelected(undefined)} />}
  </SafeAreaView>;
}

function Action({ label, onPress, disabled = false }: { label: string; onPress(): void; disabled?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
    style={{ minHeight: 44, minWidth: 44, justifyContent: "center", paddingHorizontal: 8, opacity: disabled ? 0.45 : 1 }}>
    <Text numberOfLines={2} style={{ color: ui.accent, fontFamily: fonts.sansMedium, fontSize: 14 }}>{label}</Text>
  </Pressable>;
}
