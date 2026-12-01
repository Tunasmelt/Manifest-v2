import { useState, useCallback, useRef } from "react";
import { ActivityIndicator, FlatList, Pressable, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Link, useFocusEffect } from "expo-router";
import { listAuthorDocuments, type DocumentCursor } from "@manifest/db/documents";
import type { Document } from "@manifest/types";
import { useAuth } from "@/lib/auth-context";
import { mobileFirebase } from "@/lib/firebase";

const PAGE_SIZE = 20;

export default function LibraryScreen() {
  const { user, loading: authLoading } = useAuth();
  const [items, setItems] = useState<Document[]>([]);
  const [cursor, setCursor] = useState<DocumentCursor | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState(false);
  const latestRequest = useRef(0);
  const ownerId = user?.id;

  const load = useCallback(async (next?: DocumentCursor) => {
    const request = ++latestRequest.current;
    if (!ownerId) {
      setItems([]);
      setCursor(null);
      setLoading(false);
      return;
    }

    setLoading(!next);
    setLoadingMore(Boolean(next));
    setError(false);
    try {
      const { items: documents, nextCursor } = await listAuthorDocuments(mobileFirebase().db, ownerId, {
        pageSize: PAGE_SIZE, cursor: next ?? null,
      });
      if (request !== latestRequest.current) return;
      setItems((previous) => next ? [...previous, ...documents.filter((item) => !previous.some(({ id }) => id === item.id))] : documents);
      setCursor(nextCursor);
    } catch {
      if (request === latestRequest.current) setError(true);
    } finally {
      if (request === latestRequest.current) {
        setLoading(false);
        setLoadingMore(false);
      }
    }
  }, [ownerId]);

  useFocusEffect(useCallback(() => {
    setItems([]);
    setCursor(null);
    void load();
    return () => { latestRequest.current++; };
  }, [load]));

  if (authLoading || loading) {
    return <SafeAreaView className="flex-1 bg-paper items-center justify-center"><ActivityIndicator color="#D4A24C" /></SafeAreaView>;
  }

  if (!ownerId) {
    return (
      <SafeAreaView className="flex-1 bg-paper items-center justify-center px-8">
        <Text className="text-xl font-medium text-ink text-center mb-2">Your library</Text>
        <Text className="text-sm text-muted text-center mb-8">Sign in to see your documents.</Text>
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
      <View className="px-5 pt-4 pb-2">
        <Text className="text-2xl font-medium text-ink">Library</Text>
        <Text className="text-sm text-muted mt-0.5">Your documents</Text>
      </View>
      <FlatList
        data={items.filter((item) => item.ownerId === ownerId)}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <Link href={`/editor/${item.id}`} asChild>
            <Pressable className="border border-border rounded-xl p-4">
              <Text className="text-base font-medium text-ink">{item.title}</Text>
              <Text className="text-sm text-muted mt-1">{item.pageCount} {item.pageCount === 1 ? "page" : "pages"} · {item.wordCount} words</Text>
            </Pressable>
          </Link>
        )}
        ListEmptyComponent={!error ? <Text className="text-muted text-center py-6">Create a document to see it here.</Text> : null}
        ListFooterComponent={
          error || cursor ? (
            <Pressable
              onPress={() => void load(cursor ?? undefined)}
              disabled={loadingMore}
              className="border border-border rounded-xl px-6 py-2.5 self-center"
            >
              <Text className="text-sm font-medium text-ink">
                {loadingMore ? "Loading…" : error ? "Couldn't load documents. Retry" : "Load more"}
              </Text>
            </Pressable>
          ) : null
        }
        contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 40, gap: 8 }}
        onRefresh={() => void load()}
        refreshing={false}
      />
    </SafeAreaView>
  );
}
