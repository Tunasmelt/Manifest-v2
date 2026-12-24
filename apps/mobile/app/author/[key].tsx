import { useCallback, useEffect, useRef, useState } from "react";
import { FlatList, Text, View } from "react-native";
import { Stack, useFocusEffect, useLocalSearchParams, useNavigation, useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { fonts, palette } from "@manifest/config/tokens";
import { Avatar, Button, EmptyState, SkeletonCard } from "@manifest/ui";
import { discoveryCard } from "@manifest/db/explore";
import { DocCard } from "@/components/DocCard";
import { useAuth } from "@/lib/auth-context";
import { mobileNeonDiscover } from "@/lib/neon-editor";
import { createMobileAuthorController } from "@/lib/public-discovery";

const ui = palette.dark;

export default function AuthorScreen() {
  const { key, by } = useLocalSearchParams<{ key: string; by?: string }>();
  const { user } = useAuth();
  return <AuthorPage key={JSON.stringify([key, by, user?.id])} target={by === "id" ? { ownerId: key } : { username: key }} viewerUid={user?.id ?? null} />;
}

function AuthorPage({ target, viewerUid }: { target: { username: string } | { ownerId: string }; viewerUid: string | null }) {
  const router = useRouter();
  const navigation = useNavigation();
  const [controller] = useState(() => createMobileAuthorController(target, viewerUid, mobileNeonDiscover));
  const [snapshot, setSnapshot] = useState(() => controller.snapshot());
  const mounted = useRef(true);
  const work = useRef<Promise<boolean> | null>(null);
  const following = useRef(false);
  const leaving = useRef(false);
  const [changingFollow, setChangingFollow] = useState(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => navigation.addListener("beforeRemove", event => {
    if (!following.current || !controller.snapshot().busy || !work.current) return;
    event.preventDefault();
    if (leaving.current) return;
    leaving.current = true;
    void work.current.then(() => {
      leaving.current = false;
      if (mounted.current) navigation.dispatch(event.data.action);
    });
  }), [controller, navigation]);
  async function run(action: () => Promise<boolean>) {
    if (controller.snapshot().busy) return;
    const pending = action(); work.current = pending; setSnapshot(controller.snapshot());
    await pending;
    if (mounted.current) setSnapshot(controller.snapshot());
  }
  async function changeFollowing(value: boolean) {
    if (controller.snapshot().busy) return;
    following.current = true;
    setChangingFollow(true);
    try { await run(() => controller.setFollowing(value)); }
    finally { following.current = false; if (mounted.current) setChangingFollow(false); }
  }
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
  const author = snapshot.profile;
  return <SafeAreaView style={{ flex: 1, backgroundColor: ui.bg }} edges={["top"]}>
    <Stack.Screen options={{ gestureEnabled: !changingFollow }} />
    <View style={{ paddingHorizontal: 20, flexDirection: "row", justifyContent: "space-between" }}>
      <Button label="Back" variant="ghost" onPress={() => router.canGoBack() ? router.back() : router.replace("/collections")} />
      <Button label="Collections" variant="ghost" onPress={() => router.push("/collections")} />
    </View>
    {!author ? snapshot.status === "loading" ? <View style={{ padding: 20, gap: 16 }}><SkeletonCard /><SkeletonCard /></View>
      : <EmptyState title="Author unavailable" body={snapshot.error ?? "This public author could not be loaded."} actionLabel="Retry" onAction={() => void run(() => controller.load())} />
      : <FlatList data={snapshot.documents} keyExtractor={document => document.id} contentContainerStyle={{ padding: 20, paddingBottom: 40 }}
        refreshing={snapshot.status === "loading"} onRefresh={() => void run(() => controller.load())}
        ListHeaderComponent={<View style={{ gap: 16, paddingBottom: 16 }}>
          <Avatar name={author.profile.displayName || author.profile.username} uri={author.profile.avatarUrl ?? null} size={64} />
          <Text accessibilityRole="header" style={{ color: ui.text, fontFamily: fonts.display, fontSize: 30 }}>{author.profile.displayName || author.profile.username}</Text>
          <Text style={{ color: ui.textMuted, fontFamily: fonts.mono }}>@{author.profile.username}</Text>
          <Text style={{ color: ui.text, fontFamily: fonts.sans }}>{author.followerCount} followers · {author.followingCount} following</Text>
          {!viewerUid ? <Button label="Sign in to follow" onPress={() => router.push("/(auth)/login")} />
            : viewerUid === author.profile.id ? <Text style={{ color: ui.textMuted }}>Your public profile</Text>
              : author.following === null ? <Button label="Refresh follow status" disabled={snapshot.busy} variant="secondary" onPress={() => void run(() => controller.load())} />
                : <Button label={author.following ? "Unfollow" : "Follow"} disabled={snapshot.busy} onPress={() => void changeFollowing(!author.following)} />}
          {snapshot.busy && <Text accessibilityLiveRegion="polite" style={{ color: ui.accent }}>Checking author…</Text>}
          {!!(snapshot.error || snapshot.followError) && <Text accessibilityRole="alert" style={{ color: ui.text }}>{snapshot.error || snapshot.followError}</Text>}
          {snapshot.error && <Button label="Retry author" disabled={snapshot.busy} variant="secondary" onPress={() => void run(() => controller.load())} />}
          <Text accessibilityRole="header" style={{ color: ui.text, fontFamily: fonts.display, fontSize: 22 }}>Published writing</Text>
        </View>}
        renderItem={({ item }) => <DocCard item={discoveryCard(item)} />}
        ListEmptyComponent={snapshot.status === "ready" ? <EmptyState title="No public writing yet" /> : null}
        ListFooterComponent={<View style={{ gap: 12, paddingTop: 16 }}>
          {snapshot.pageError && <Text accessibilityRole="alert" style={{ color: ui.text }}>{snapshot.pageError}</Text>}
          {snapshot.nextCursor && <Button label={snapshot.pageError ? "Retry loading more" : "Load more"} disabled={snapshot.busy} variant="secondary" fullWidth onPress={() => void run(() => controller.loadMore())} />}
        </View>} />}
  </SafeAreaView>;
}
