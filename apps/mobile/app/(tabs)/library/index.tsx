import { useState, useCallback, useRef } from "react";
import { FlatList, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import { Button, EmptyState, SegmentedControl, Skeleton, SkeletonCard } from "@manifest/ui";
import { ScreenTitle } from "@/components/ui/Chip";
import { DocumentRow, SectionHeader, relativeTime } from "@/components/library/DocumentRow";
import { listAuthorDocuments, type DocumentCursor } from "@manifest/db/documents";
import { fetchSharedDocuments, type SharedDocument } from "@manifest/db/collaborators";
import type { Document } from "@manifest/types";
import { useAuth } from "@/lib/auth-context";
import { mobileFirebase } from "@/lib/firebase";

const PAGE_SIZE = 20;

export default function LibraryScreen() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const [stateFilter, setStateFilter] = useState<"all" | Document["contentState"]>("all");
  const [shared, setShared] = useState<SharedDocument[]>([]);
  const [sharedStatus, setSharedStatus] = useState<"loading" | "ready" | "error">("loading");
  const sharedRequest = useRef(0);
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

  const loadShared = useCallback(async () => {
    const request = ++sharedRequest.current;
    setShared([]);
    if (!ownerId) return;
    setSharedStatus("loading");
    try {
      const documents = await fetchSharedDocuments(mobileFirebase().functions);
      if (request !== sharedRequest.current) return;
      setShared(documents);
      setSharedStatus("ready");
    } catch {
      if (request === sharedRequest.current) setSharedStatus("error");
    }
  }, [ownerId]);

  useFocusEffect(useCallback(() => {
    setItems([]);
    setCursor(null);
    void load();
    void loadShared();
    return () => { latestRequest.current++; sharedRequest.current++; };
  }, [load, loadShared]));

  if (authLoading || loading) {
    return (
      <SafeAreaView className="flex-1 bg-canvas px-5 pt-6" edges={["top"]}>
        <ScreenTitle kicker="Studio" title="Library" />
        <View className="mt-6 gap-3">
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </View>
      </SafeAreaView>
    );
  }

  if (!ownerId) {
    return (
      <SafeAreaView className="flex-1 justify-center bg-canvas">
        <EmptyState
          mark="▤"
          kicker="Library"
          title="Your library"
          body="Sign in to see your documents."
          actionLabel="Sign in"
          onAction={() => router.push("/(auth)/login")}
        />
      </SafeAreaView>
    );
  }

  const own = items.filter((item) => item.ownerId === ownerId);
  const visible = stateFilter === "all" ? own : own.filter((item) => item.contentState === stateFilter);

  return (
    <SafeAreaView className="flex-1 bg-canvas" edges={["top"]}>
      <FlatList
        data={visible}
        keyExtractor={(item) => item.id}
        ListHeaderComponent={
          <View className="pt-6">
            <ScreenTitle kicker="Studio" title="Library" />
            <Text className="mt-1 font-sans text-[14px] text-content-2">
              {own.length} {own.length === 1 ? "document" : "documents"}
              {cursor ? "+" : ""}
            </Text>
            <View className="mt-4">
              <SegmentedControl
                accessibilityLabel="Content state"
                options={[
                  { value: "all", label: "All" },
                  { value: "private", label: "Private" },
                  { value: "draft", label: "Draft" },
                  { value: "public", label: "Public" },
                ]}
                value={stateFilter}
                onChange={setStateFilter}
              />
            </View>
            <SectionHeader label="Your documents" count={visible.length} />
          </View>
        }
        renderItem={({ item }) => (
          <DocumentRow
            title={item.title}
            format={item.format}
            contentState={item.contentState}
            scheduled={item.contentState === "draft" && Boolean(item.scheduledPublishAt)}
            meta={`${item.pageCount} ${item.pageCount === 1 ? "page" : "pages"} · ${item.wordCount.toLocaleString()} words · ${relativeTime(item.updatedAt)}`}
            onPress={() => router.push(`/editor/${item.id}`)}
          />
        )}
        ListEmptyComponent={
          !error ? (
            <EmptyState
              mark="✦"
              title={stateFilter === "all" ? "Nothing here yet" : `No ${stateFilter} documents`}
              body={stateFilter === "all" ? "Create a document to see it here." : "Documents move here as their content state changes."}
            />
          ) : null
        }
        ListFooterComponent={
          <View className="pb-4">
            {(error || cursor) && (
              <View className="items-center pt-5">
                <Button
                  label={loadingMore ? "Loading…" : error ? "Couldn't load documents. Retry" : "Load more"}
                  variant="secondary"
                  size="sm"
                  disabled={loadingMore}
                  onPress={() => void load(cursor ?? undefined)}
                />
              </View>
            )}
            <SectionHeader label="Shared with me" {...(sharedStatus === "ready" ? { count: shared.length } : {})} />
            {sharedStatus === "loading" && (
              <View className="gap-3 pt-3">
                <Skeleton height={56} rounded="md" />
              </View>
            )}
            {sharedStatus === "error" && (
              <View className="items-start pt-4">
                <Button label="Couldn't load shared documents. Retry" variant="ghost" size="sm" onPress={() => void loadShared()} />
              </View>
            )}
            {sharedStatus === "ready" && shared.length === 0 && (
              <Text className="pt-4 font-sans text-[14px] text-content-muted">No shared documents yet.</Text>
            )}
            {shared.map(({ document, role }) => (
              <DocumentRow
                key={document.id}
                title={document.title}
                format={document.format}
                role={role}
                meta={document.authorSummary ? `by ${document.authorSummary.displayName || document.authorSummary.username}` : "Shared with you"}
                onPress={() => router.push(role === "editor" ? `/editor/${document.id}` : `/read/${document.id}`)}
              />
            ))}
          </View>
        }
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 40 }}
        onRefresh={() => { void load(); void loadShared(); }}
        refreshing={false}
      />
    </SafeAreaView>
  );
}
