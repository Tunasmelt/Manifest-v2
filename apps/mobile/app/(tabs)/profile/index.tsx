import { useState, useEffect } from "react";
import {
  View,
  Text,
  ScrollView,
  Pressable,
  Image,
  ActivityIndicator,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Link } from "expo-router";
import { useAuth } from "@/lib/auth-context";
import { collection, getDocs, orderBy, query, where } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { computeStreaks, localDateKey } from "@manifest/core";
import { discoveryCard } from "@manifest/db/explore";
import { DocumentSchema } from "@manifest/types";
import { mobileFirebase } from "@/lib/firebase";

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
    const { db, functions } = mobileFirebase();
    const home = httpsCallable<Record<string, never>, { sessions: { date: string; wordCount: number }[] }>(functions, "authorHome");
    const owned = query(collection(db, "documents"), where("ownerId", "==", uid), orderBy("updatedAt", "desc"));
    Promise.all([getDocs(owned), home({})]).then(([snapshots, activity]) => {
      if (!active) return;
      const docs = snapshots.docs.flatMap(snapshot => {
        if (snapshot.get("deleting")) return [];
        const parsed = DocumentSchema.safeParse({ ...snapshot.data(), id: snapshot.id });
        return parsed.success ? [discoveryCard(parsed.data)] : [];
      });
      const { sessions } = activity.data;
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
    <SafeAreaView className="flex-1 bg-paper">
      <ScrollView contentContainerClassName="pb-10">
        {/* Header */}
        <View className="px-6 pt-8 pb-6 border-b border-border">
          <View className="flex-row items-center gap-4">
            <View className="w-16 h-16 rounded-full bg-ink/10 items-center justify-center overflow-hidden">
              {profile.avatar_url ? (
                <Image
                  source={{ uri: profile.avatar_url }}
                  className="w-full h-full"
                />
              ) : (
                <Text className="text-2xl font-medium text-ink/40">
                  {profile.display_name[0]?.toUpperCase()}
                </Text>
              )}
            </View>

            <View className="flex-1">
              <Text className="text-xl font-medium text-ink" numberOfLines={1}>
                {profile.display_name}
              </Text>
              <Text className="text-sm text-muted">@{profile.username}</Text>
            </View>
          </View>

          {profile.bio && (
            <Text className="mt-4 text-sm text-ink/80 leading-relaxed">{profile.bio}</Text>
          )}

          <View className="mt-4 flex-row gap-3">
            <Link href="/(tabs)/profile/edit" asChild>
              <Pressable className="flex-1 border border-border rounded-xl py-2.5 items-center">
                <Text className="text-sm font-medium text-ink">Edit profile</Text>
              </Pressable>
            </Link>
            <Pressable
              onPress={signOut}
              className="border border-border rounded-xl px-4 py-2.5"
            >
              <Text className="text-sm text-muted">Sign out</Text>
            </Pressable>
          </View>
        </View>

        {/* Writing stats */}
        {stats && (
          <View style={{ flexDirection: "row", marginHorizontal: 24, marginTop: 20, marginBottom: 4, borderRadius: 12, overflow: "hidden", borderWidth: 1, borderColor: "#E5E5E0" }}>
            <StatCell label="Streak" value={`${stats.currentStreak}d`} accent={stats.currentStreak > 0} />
            <StatCell label="Words" value={formatBigNum(stats.totalWords)} divider />
            <StatCell label="Published" value={String(stats.publishedCount)} divider />
          </View>
        )}

        {/* Documents */}
        <View className="px-6 pt-6">
          <Text className="text-xs font-medium text-muted uppercase tracking-wider mb-4">
            Your writing
          </Text>

          {loading ? (
            <ActivityIndicator color="#D4A24C" />
          ) : fetchError ? (
            <View className="items-center py-12">
              <Text className="text-muted text-sm">Failed to load your documents.</Text>
            </View>
          ) : documents.length === 0 ? (
            <View className="items-center py-12">
              <Text className="text-muted text-sm mb-4">Nothing here yet.</Text>
              <Link href="/(tabs)/create" className="text-accent text-sm font-medium">
                Start writing
              </Link>
            </View>
          ) : (
            <View className="gap-3">
              {documents.map((doc) => (
                <Link key={doc.id} href={doc.content_state === "public" ? `/read/${doc.id}` : `/editor/${doc.id}`} asChild>
                  <Pressable className="flex-row items-center gap-3 border border-border rounded-xl p-3.5">
                    {/* Thumb */}
                    <View className="w-12 h-14 rounded-lg bg-paper-warm items-center justify-center overflow-hidden flex-shrink-0">
                      {doc.cover_image_url ? (
                        <Image source={{ uri: doc.cover_image_url }} className="w-full h-full" />
                      ) : (
                        <Text className="text-lg font-medium text-ink/30">
                          {doc.title[0]?.toUpperCase()}
                        </Text>
                      )}
                    </View>

                    <View className="flex-1 min-w-0">
                      <Text className="text-sm font-medium text-ink" numberOfLines={1}>
                        {doc.title}
                      </Text>
                      <View className="flex-row items-center gap-2 mt-1">
                        <StateChip state={doc.content_state} />
                        <Text className="text-xs text-muted">{formatEtr(doc.word_count)}</Text>
                      </View>
                    </View>
                  </Pressable>
                </Link>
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
    <View
      style={{
        flex:            1,
        alignItems:      "center",
        paddingVertical: 14,
        borderLeftWidth: divider ? 1 : 0,
        borderLeftColor: "#E5E5E0",
        backgroundColor: "#FAFAF8",
      }}
    >
      <Text
        style={{
          fontSize:      20,
          fontWeight:    "600",
          color:         accent ? "#D4A24C" : "#1A1A1A",
          lineHeight:    24,
        }}
      >
        {value}
      </Text>
      <Text
        style={{
          fontSize:      10,
          color:         "#6B6B6B",
          marginTop:     2,
          letterSpacing: 0.4,
          textTransform: "uppercase",
        }}
      >
        {label}
      </Text>
    </View>
  );
}

function formatBigNum(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000)     return `${(n / 1_000).toFixed(1)}k`;
  return String(n);
}

function StateChip({ state }: { state: Document["content_state"] }) {
  const config = {
    private: { label: "Private", className: "bg-border/60 text-muted" },
    draft: { label: "Draft", className: "bg-paper-warm text-ink" },
    public: { label: "Public", className: "bg-accent/10 text-accent" },
  } as const;

  const { label, className } = config[state];

  return (
    <View className={`px-2 py-0.5 rounded-full ${className}`}>
      <Text className={`text-xs ${className}`}>{label}</Text>
    </View>
  );
}
