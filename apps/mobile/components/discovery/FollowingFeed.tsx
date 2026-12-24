import { useCallback, useEffect, useRef, useState } from "react";
import { FlatList, Text, View } from "react-native";
import { useFocusEffect } from "expo-router";
import { discoveryCard } from "@manifest/db/explore";
import { palette } from "@manifest/config/tokens";
import { Button, EmptyState, SkeletonCard } from "@manifest/ui";
import { DocCard } from "@/components/DocCard";
import { mobileNeonDiscover } from "@/lib/neon-editor";
import { createMobileFollowingController } from "@/lib/public-discovery";

export function FollowingFeed({ viewerUid }: { viewerUid: string | null }) {
  const [controller] = useState(() => createMobileFollowingController(viewerUid, mobileNeonDiscover));
  const [snapshot, setSnapshot] = useState(() => controller.snapshot());
  const work = useRef<Promise<boolean> | null>(null);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const refresh = useCallback(async () => {
    if (controller.snapshot().busy) return;
    const pending = controller.load(); work.current = pending; setSnapshot(controller.snapshot());
    await pending;
    if (mounted.current) setSnapshot(controller.snapshot());
  }, [controller]);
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
  if (snapshot.status === "loading" && !snapshot.documents.length) return <View style={{ padding: 20, gap: 16 }}><SkeletonCard /><SkeletonCard /></View>;
  return <FlatList data={snapshot.documents} keyExtractor={document => document.id} contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 40 }}
    refreshing={snapshot.status === "loading"} onRefresh={() => void refresh()}
    ListHeaderComponent={<View style={{ gap: 12, paddingVertical: 12 }}>
      <Text style={{ color: palette.dark.textMuted }}>Up to 20 latest public pieces from authors you follow.</Text>
      {snapshot.error && <><Text accessibilityRole="alert" style={{ color: palette.dark.text }}>{snapshot.error}</Text><Button label="Retry Following" variant="secondary" disabled={snapshot.busy} onPress={() => void refresh()} /></>}
    </View>}
    renderItem={({ item }) => <DocCard item={discoveryCard(item)} />}
    ListEmptyComponent={snapshot.status === "ready" ? <EmptyState title="No recent public pieces" body="Follow authors or return after they publish." /> : null} />;
}
