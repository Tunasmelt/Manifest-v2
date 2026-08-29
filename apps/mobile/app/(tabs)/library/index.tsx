import { useState, useEffect, useCallback } from "react";
import {
  View,
  Text,
  FlatList,
  Pressable,
  ActivityIndicator,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Link } from "expo-router";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/auth-context";
import { DocCard, type DocCardItem } from "@/components/DocCard";

type BookmarkRow = {
  id:         string;
  created_at: string;
  documents:  DocCardItem | null;
};

export default function LibraryScreen() {
  const { user } = useAuth();
  const [items,      setItems]      = useState<DocCardItem[]>([]);
  const [loading,    setLoading]    = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  // Fix 7: surface fetch errors instead of silently showing empty list
  const [fetchError, setFetchError] = useState(false);

  const load = useCallback(async (silent = false) => {
    // Fix 6: clear previous user's items immediately when user becomes null
    // so the sign-out gate never flashes another user's bookmarks
    if (!user) {
      setItems([]);
      setLoading(false);
      return;
    }

    if (!silent) setLoading(true);
    else setRefreshing(true);
    setFetchError(false);

    const { data, error } = await supabase
      .from("bookmarks")
      .select(
        `id, created_at,
         documents!bookmarks_document_id_fkey(
           id, title, format, word_count, page_count, cover_image_url,
           profiles!documents_owner_id_fkey(username, display_name, avatar_url)
         )`
      )
      .eq("user_id", user.id)
      .order("created_at", { ascending: false });

    if (error) {
      setFetchError(true);
      setLoading(false);
      setRefreshing(false);
      return;
    }

    const rows = ((data ?? []) as BookmarkRow[])
      .map((b) => b.documents)
      .filter((d): d is DocCardItem => d !== null);

    setItems(rows);
    setLoading(false);
    setRefreshing(false);
  }, [user]);

  useEffect(() => { void load(); }, [load]);

  // ── Not signed in ──────────────────────────────────────────────────────────
  if (!user && !loading) {
    return (
      <SafeAreaView className="flex-1 bg-paper items-center justify-center px-8" edges={["top"]}>
        <Text className="text-3xl mb-3" style={{ opacity: 0.15 }}>▤</Text>
        <Text className="text-xl font-medium text-ink text-center mb-2">Your library</Text>
        <Text className="text-sm text-muted text-center mb-8">
          Sign in to save documents and build your reading library.
        </Text>
        <Link href="/(auth)/login" asChild>
          <Pressable className="bg-accent px-8 py-3 rounded-xl">
            <Text className="text-paper font-semibold">Sign in</Text>
          </Pressable>
        </Link>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView className="flex-1 bg-paper" edges={["top"]}>
      {/* Header */}
      <View className="px-5 pt-4 pb-2">
        <Text className="text-2xl font-medium text-ink">Library</Text>
        <Text className="text-sm text-muted mt-0.5">Your saved documents</Text>
      </View>

      {loading ? (
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator color="#D4A24C" />
        </View>
      ) : fetchError ? (
        // Fix 7: actionable error state with retry
        <View className="flex-1 items-center justify-center px-8">
          <Text className="text-3xl mb-3" style={{ opacity: 0.15 }}>⚠</Text>
          <Text className="text-base text-muted text-center mb-5">
            Couldn&apos;t load your library.{"\n"}Check your connection and try again.
          </Text>
          <Pressable
            onPress={() => void load()}
            className="border border-border rounded-xl px-6 py-2.5"
          >
            <Text className="text-sm font-medium text-ink">Retry</Text>
          </Pressable>
        </View>
      ) : items.length === 0 ? (
        <View className="flex-1 items-center justify-center px-8">
          <Text className="text-3xl mb-3" style={{ opacity: 0.15 }}>▤</Text>
          <Text className="text-base text-muted text-center">
            Nothing saved yet.{"\n"}Tap the bookmark icon while reading to save a document.
          </Text>
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => <DocCard item={item} />}
          contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 40, gap: 8 }}
          showsVerticalScrollIndicator={false}
          onRefresh={() => void load(true)}
          refreshing={refreshing}
          ListHeaderComponent={
            <Text
              style={{
                fontSize: 11, color: "#6B6B6B",
                textTransform: "uppercase", letterSpacing: 1,
                marginBottom: 10,
              }}
            >
              {items.length} saved
            </Text>
          }
        />
      )}
    </SafeAreaView>
  );
}
