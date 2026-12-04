import { useState, useEffect } from "react";
import { View, Text, Pressable, ActivityIndicator } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { mobileFirebase } from "@/lib/firebase";
import { readDocument } from "@manifest/db/documents";
import { listDocumentPages } from "@manifest/db/pages";
import { CanvasPreview } from "@/components/editor/canvas/CanvasPreview";
import type { Document, Page } from "@manifest/types";
import { palette } from "@manifest/config/tokens";

/**
 * M8 Phase 1 read-only proof: renders a document's real pages through the
 * new Skia CanvasPreview, side by side with the plain-text editor at
 * /editor/[id]. Reachable from there via "Preview canvas" — not wired into
 * navigation as a replacement, since text editing (phase 3) doesn't exist
 * here yet and the existing editor is the only way to actually write on
 * mobile today.
 */
export default function CanvasPreviewScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();

  const [doc,        setDoc]        = useState<Document | null>(null);
  const [pages,       setPages]     = useState<Page[]>([]);
  const [pageIndex,   setPageIndex] = useState(0);
  const [loading,     setLoading]   = useState(true);
  const [error,       setError]     = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setLoading(true);
      setError(null);
      setPageIndex(0);
      try {
        const { db } = mobileFirebase();
        const [document, documentPages] = await Promise.all([readDocument(db, id), listDocumentPages(db, id)]);
        if (cancelled) return;
        setDoc(document);
        setPages(documentPages);
      } catch {
        if (!cancelled) setError("Couldn't load the canvas preview.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void load();
    return () => { cancelled = true; };
  }, [id]);

  if (loading) {
    return (
      <SafeAreaView className="flex-1 bg-canvas items-center justify-center">
        <ActivityIndicator color={palette.dark.accent} />
      </SafeAreaView>
    );
  }

  if (error || !doc) {
    return (
      <SafeAreaView className="flex-1 bg-canvas items-center justify-center px-6">
        <Text className="font-display text-[20px] text-content text-center">{error ?? "Something went wrong."}</Text>
        <Pressable onPress={() => router.back()} className="mt-4 min-h-touch justify-center px-4">
          <Text className="font-sans-medium text-[14px] text-content-muted">Go back</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  const activePage = pages[pageIndex];
  const blocks = activePage?.content.blocks ?? [];

  return (
    <SafeAreaView className="flex-1 bg-canvas">
      {/* Header */}
      <View className="flex-row items-center justify-between px-4 py-3">
        <Pressable onPress={() => router.back()} accessibilityRole="button" className="min-h-touch justify-center">
          <Text className="font-sans-medium text-[14px] text-content-muted">← Back</Text>
        </Pressable>
        <Text className="font-display text-[17px] text-content" numberOfLines={1}>
          {doc.title}
        </Text>
        <View style={{ width: 44 }} />
      </View>

      {/* Canvas */}
      <View className="flex-1 items-center justify-center px-4">
        {pages.length === 0 ? (
          <Text className="font-sans-medium text-[14px] text-content-muted">This document has no pages yet.</Text>
        ) : (
          <CanvasPreview
            format={doc.format}
            blocks={blocks}
            typographyPreset={doc.typographyPreset}
          />
        )}
      </View>

      {/* Page nav */}
      {pages.length > 1 && (
        <View className="flex-row items-center justify-center gap-6 py-4">
          <Pressable
            onPress={() => setPageIndex((i) => Math.max(0, i - 1))}
            disabled={pageIndex === 0}
          >
            <Text className={pageIndex === 0 ? "font-sans-medium text-line-strong" : "font-sans-medium text-gold-text"}>Prev</Text>
          </Pressable>
          <Text className="font-mono text-[11px] text-content-muted">
            {pageIndex + 1} / {pages.length}
          </Text>
          <Pressable
            onPress={() => setPageIndex((i) => Math.min(pages.length - 1, i + 1))}
            disabled={pageIndex === pages.length - 1}
          >
            <Text className={pageIndex === pages.length - 1 ? "font-sans-medium text-line-strong" : "font-sans-medium text-gold-text"}>Next</Text>
          </Pressable>
        </View>
      )}
    </SafeAreaView>
  );
}
