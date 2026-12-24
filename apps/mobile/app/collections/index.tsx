import { useCallback, useEffect, useRef, useState } from "react";
import { FlatList, Pressable, Text, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { fonts, palette } from "@manifest/config/tokens";
import { Button, EmptyState, SkeletonCard } from "@manifest/ui";
import { mobileNeonDiscover } from "@/lib/neon-editor";
import { createMobileCollectionController } from "@/lib/public-discovery";

const ui = palette.dark;

export default function CollectionsScreen() {
  const router = useRouter();
  const [controller] = useState(() => createMobileCollectionController(null, mobileNeonDiscover));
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
    <View style={{ padding: 20, gap: 12 }}>
      <Button label="Back" variant="ghost" onPress={() => router.canGoBack() ? router.back() : router.replace("/(auth)/login")} />
      <Text accessibilityRole="header" style={{ color: ui.text, fontFamily: fonts.display, fontSize: 30 }}>Collections</Text>
      <Text style={{ color: ui.textMuted }}>The latest ten curated collections.</Text>
      {snapshot.error && <><Text accessibilityRole="alert" style={{ color: ui.text }}>{snapshot.error}</Text><Button label="Retry collections" disabled={snapshot.busy} variant="secondary" onPress={() => void load()} /></>}
    </View>
    {snapshot.status === "loading" && !snapshot.collections.length ? <View style={{ padding: 20 }}><SkeletonCard /></View>
      : <FlatList data={snapshot.collections} keyExtractor={collection => collection.slug} contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 40 }}
        refreshing={snapshot.status === "loading"} onRefresh={() => void load()}
        renderItem={({ item }) => <Pressable accessibilityRole="button" accessibilityLabel={`Open collection ${item.title}`} onPress={() => router.push({ pathname: "/collection/[slug]", params: { slug: item.slug } })}
          style={{ minHeight: 64, paddingVertical: 20, gap: 8, borderBottomWidth: 1, borderColor: ui.border }}>
          <Text style={{ color: ui.text, fontFamily: fonts.display, fontSize: 22 }}>{item.title}</Text>
          {item.tagline && <Text style={{ color: ui.textMuted, fontFamily: fonts.sans }}>{item.tagline}</Text>}
        </Pressable>}
        ListEmptyComponent={snapshot.status === "ready" ? <EmptyState title="No collections yet" /> : null} />}
  </SafeAreaView>;
}
