import { useCallback, useEffect, useRef, useState } from "react";
import { FlatList, Text, View } from "react-native";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { fonts, palette } from "@manifest/config/tokens";
import { Button, EmptyState, SkeletonCard } from "@manifest/ui";
import { discoveryCard } from "@manifest/db/explore";
import { DocCard } from "@/components/DocCard";
import { mobileNeonDiscover } from "@/lib/neon-editor";
import { createMobileCollectionController } from "@/lib/public-discovery";

const ui = palette.dark;

export default function CollectionScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  return <CollectionPage key={slug} slug={slug} />;
}

function CollectionPage({ slug }: { slug: string }) {
  const router = useRouter();
  const [controller] = useState(() => createMobileCollectionController(slug, mobileNeonDiscover));
  const [snapshot, setSnapshot] = useState(() => controller.snapshot());
  const mounted = useRef(true);
  const work = useRef<Promise<boolean> | null>(null);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  async function load() { if (controller.snapshot().busy) return; const pending = controller.load(); work.current = pending; setSnapshot(controller.snapshot()); await pending; if (mounted.current) setSnapshot(controller.snapshot()); }
  useFocusEffect(useCallback(() => {
    let active = true;
    void (async () => {
      while (controller.snapshot().busy && work.current) await work.current;
      if (!active) return;
      const pending = controller.load(); work.current = pending; setSnapshot(controller.snapshot());
      await pending;
      if (active) setSnapshot(controller.snapshot());
    })();
    return () => { active = false; };
  }, [controller]));
  return <SafeAreaView style={{ flex: 1, backgroundColor: ui.bg }} edges={["top"]}>
    <View style={{ paddingHorizontal: 20 }}><Button label="Collections" variant="ghost" onPress={() => router.canGoBack() ? router.back() : router.replace("/collections")} /></View>
    {!snapshot.collection ? snapshot.status === "loading" ? <View style={{ padding: 20 }}><SkeletonCard /></View>
      : <EmptyState title="Collection unavailable" body={snapshot.error ?? "This collection could not be loaded."} actionLabel="Retry" onAction={() => void load()} />
      : <FlatList data={snapshot.collection.entries} keyExtractor={entry => entry.document.id} contentContainerStyle={{ padding: 20, paddingBottom: 40 }}
        refreshing={snapshot.status === "loading"} onRefresh={() => void load()}
        ListHeaderComponent={<View style={{ gap: 12, paddingBottom: 16 }}>
          <Text accessibilityRole="header" style={{ color: ui.text, fontFamily: fonts.display, fontSize: 30 }}>{snapshot.collection.title}</Text>
          {snapshot.collection.tagline && <Text style={{ color: ui.textMuted, fontFamily: fonts.sans }}>{snapshot.collection.tagline}</Text>}
          {snapshot.error && <><Text accessibilityRole="alert" style={{ color: ui.text }}>{snapshot.error}</Text><Button label="Retry collection" disabled={snapshot.busy} variant="secondary" onPress={() => void load()} /></>}
        </View>}
        renderItem={({ item }) => <View><DocCard item={discoveryCard(item.document)} />{item.note && <Text style={{ color: ui.textSecondary, fontFamily: fonts.sans, paddingVertical: 12 }}>{item.note}</Text>}</View>}
        ListEmptyComponent={snapshot.status === "ready" ? <EmptyState title="No public entries yet" /> : null} />}
  </SafeAreaView>;
}
