import { useState, useEffect } from "react";
import { View, Text, Pressable, ActivityIndicator } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "@/lib/supabase";
import { CanvasPreview } from "@/components/editor/canvas/CanvasPreview";
import type { CanvasBlock, CanvasFormat } from "@manifest/types";
import type { Database } from "@manifest/db/types";

type Document = Database["public"]["Tables"]["documents"]["Row"];
type Page     = Database["public"]["Tables"]["pages"]["Row"];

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
      if (!id) return;
      const [docRes, pagesRes] = await Promise.all([
        supabase.from("documents").select("*").eq("id", id).single(),
        supabase.from("pages").select("*").eq("document_id", id).order("position", { ascending: true }),
      ]);

      if (cancelled) return;

      if (docRes.error || !docRes.data) {
        setError(docRes.error?.message ?? "Document not found.");
        setLoading(false);
        return;
      }

      setDoc(docRes.data);
      setPages(pagesRes.data ?? []);
      setLoading(false);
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
  const blocks: CanvasBlock[] = (activePage?.content as { blocks?: CanvasBlock[] } | null)?.blocks ?? [];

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
            format={doc.format as CanvasFormat}
            blocks={blocks}
            typographyPreset={doc.typography_preset}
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
