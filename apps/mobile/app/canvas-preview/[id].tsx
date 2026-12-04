import { useState, useEffect } from "react";
import { View, Text, Pressable, ActivityIndicator } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { mobileNeonEditor } from "@/lib/neon-editor";
import { CanvasPreview } from "@/components/editor/canvas/CanvasPreview";
import type { Document, Page } from "@manifest/types";

/**
 * Read-only canvas preview of a document's pages through the Skia CanvasPreview.
 * FEAT-005 (ADR-008): opens the document through the Neon editor; image zones load
 * through the editor's image route (FEAT-006).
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
        const { document, pages: documentPages } = await mobileNeonEditor({ kind: "open", documentId: id });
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
      <SafeAreaView className="flex-1 bg-ink items-center justify-center">
        <ActivityIndicator color="#D4A24C" />
      </SafeAreaView>
    );
  }

  if (error || !doc) {
    return (
      <SafeAreaView className="flex-1 bg-ink items-center justify-center px-6">
        <Text className="text-paper text-base text-center">{error ?? "Something went wrong."}</Text>
        <Pressable onPress={() => router.back()} className="mt-4">
          <Text className="text-muted text-sm">Go back</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  const activePage = pages[pageIndex];
  const blocks = activePage?.content.blocks ?? [];

  return (
    <SafeAreaView className="flex-1 bg-ink">
      {/* Header */}
      <View className="flex-row items-center justify-between px-4 py-3">
        <Pressable onPress={() => router.back()}>
          <Text className="text-muted text-sm">← Back</Text>
        </Pressable>
        <Text className="text-paper text-sm font-medium" numberOfLines={1}>
          {doc.title}
        </Text>
        <View style={{ width: 44 }} />
      </View>

      {/* Canvas */}
      <View className="flex-1 items-center justify-center px-4">
        {pages.length === 0 ? (
          <Text className="text-muted text-sm">This document has no pages yet.</Text>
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
            <Text className={pageIndex === 0 ? "text-ink4" : "text-muted"}>Prev</Text>
          </Pressable>
          <Text className="text-muted text-xs font-mono">
            {pageIndex + 1} / {pages.length}
          </Text>
          <Pressable
            onPress={() => setPageIndex((i) => Math.min(pages.length - 1, i + 1))}
            disabled={pageIndex === pages.length - 1}
          >
            <Text className={pageIndex === pages.length - 1 ? "text-ink4" : "text-muted"}>Next</Text>
          </Pressable>
        </View>
      )}
    </SafeAreaView>
  );
}
