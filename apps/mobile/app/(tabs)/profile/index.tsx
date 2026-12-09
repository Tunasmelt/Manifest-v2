import { useState, useEffect } from "react";
import { View, Text, ScrollView } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Avatar, Button, EmptyState, SkeletonCard } from "@manifest/ui";
import { DocumentRow, SectionHeader } from "@/components/library/DocumentRow";
import { useAuth } from "@/lib/auth-context";
import { computeStreaks, localDateKey } from "@manifest/core";
import { discoveryCard } from "@manifest/db/explore";
import { mobileNeonEditor } from "@/lib/neon-editor";

type Document = ReturnType<typeof discoveryCard>;

type WritingStats = {
  currentStreak: number;
  totalWords:    number;
  publishedCount: number;
};

function formatEtr(wordCount: number | null) {
  return `${Math.max(1, Math.round((wordCount ?? 0) / 200))} min`;
}

export default function ProfileScreen() {
  const { profile, signOut } = useAuth();
  const router = useRouter();
  const [documents, setDocuments]     = useState<Document[]>([]);
  const [stats, setStats]             = useState<WritingStats | null>(null);
  const [loading, setLoading]         = useState(true);
  const [fetchError, setFetchError]   = useState(false);

  const uid = profile?.id;
  useEffect(() => {
    if (!uid) return;
    let active = true;
    setLoading(true);
    setFetchError(false);
    // FEAT-013 (ADR-008): the author's documents and writing sessions come from the Neon editor.
    Promise.all([mobileNeonEditor({ kind: "studio" }), mobileNeonEditor({ kind: "sessions" })]).then(([groups, sessions]) => {
      if (!active) return;
      const docs = Object.values(groups).flat()
        .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))
        .map(({ draftToken: _token, ...document }) => discoveryCard(document));
      const today = localDateKey(new Date(), Intl.DateTimeFormat().resolvedOptions().timeZone);
      setDocuments(docs);
      setStats({
        totalWords: sessions.reduce((total, session) => total + session.wordCount, 0),
        publishedCount: docs.filter(document => document.content_state === "public").length,
        currentStreak: computeStreaks(sessions, today).current,
      });
    }).catch(() => { if (active) setFetchError(true); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [uid]);

  if (!profile) return null;

  return (
    <SafeAreaView className="flex-1 bg-canvas" edges={["top"]}>
      <ScrollView contentContainerClassName="pb-10">
        {/* Banner: oxblood fading into ink (DESIGN.md FEAT-010 author profile) */}
        <View className="h-24 bg-oxblood">
          <View className="absolute bottom-0 left-0 right-0 h-12 bg-canvas opacity-60" />
        </View>

        <View className="-mt-10 px-5">
          <Avatar name={profile.display_name || profile.username} uri={profile.avatar_url} size={80} ring />
          <Text className="mt-4 font-display text-[28px] leading-[34px] text-content" numberOfLines={1} accessibilityRole="header">
            {profile.display_name}
          </Text>
          <Text className="mt-0.5 font-mono text-[12px] text-content-muted">@{profile.username}</Text>
          {profile.bio ? (
            <Text className="mt-3 font-serif text-[15px] leading-[24px] text-content-2">{profile.bio}</Text>
          ) : null}

          <View className="mt-5 flex-row gap-3">
            <Button label="Edit profile" variant="secondary" onPress={() => router.push("/(tabs)/profile/edit")} style={{ flex: 1 }} />
            <Button label="Sign out" variant="ghost" onPress={() => void signOut()} />
          </View>
        </View>

        {/* Writing stats */}
        {stats && (
          <View className="mx-5 mt-6 flex-row overflow-hidden rounded-lg border border-line bg-surface">
            <StatCell label="Streak" value={`${stats.currentStreak}d`} accent={stats.currentStreak > 0} />
            <StatCell label="Words" value={formatBigNum(stats.totalWords)} divider />
            <StatCell label="Published" value={String(stats.publishedCount)} divider />
          </View>
        )}

        {/* Documents */}
        <View className="px-5 pt-2">
          <SectionHeader label="Your writing" {...(!loading && !fetchError ? { count: documents.length } : {})} />

          {loading ? (
            <View className="gap-3 pt-3">
              <SkeletonCard />
              <SkeletonCard />
            </View>
          ) : fetchError ? (
            <EmptyState mark="⚠" title="Couldn't load your documents" body="Check your connection and open Profile again." />
          ) : documents.length === 0 ? (
            <EmptyState title="Nothing here yet" actionLabel="Start writing" onAction={() => router.push("/(tabs)/create")} />
          ) : (
            <View>
              {documents.map((doc) => (
                <DocumentRow
                  key={doc.id}
                  title={doc.title}
                  format={doc.format}
                  contentState={doc.content_state}
                  meta={`${formatEtr(doc.word_count)} read · ${doc.word_count.toLocaleString()} words`}
                  onPress={() => router.push(doc.content_state === "public" ? `/read/${doc.id}` : `/editor/${doc.id}`)}
                />
              ))}
            </View>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function StatCell({
  label,
  value,
  accent = false,
  divider = false,
}: {
  label:    string;
  value:    string;
  accent?:  boolean;
  divider?: boolean;
}) {
  return (
    <View className={`flex-1 items-center py-4 ${divider ? "border-l border-line" : ""}`} accessible accessibilityLabel={`${label}: ${value}`}>
      <Text className={`font-display text-[24px] leading-[28px] ${accent ? "text-gold" : "text-content"}`}>{value}</Text>
      <Text className="mt-1 font-mono text-[10px] uppercase tracking-[1.2px] text-content-muted">{label}</Text>
    </View>
  );
}

function formatBigNum(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000)     return `${(n / 1_000).toFixed(1)}k`;
  return String(n);
}
