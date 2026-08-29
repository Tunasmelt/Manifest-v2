import { useState } from "react";
import { View, Text, Image, Pressable } from "react-native";
import { useRouter } from "expo-router";

export type DocCardItem = {
  id:              string;
  title:           string;
  format:          "portrait" | "landscape" | "square";
  word_count:      number;
  page_count:      number;
  cover_image_url: string | null;
  profiles: {
    username:     string;
    display_name: string;
    avatar_url:   string | null;
  } | null;
};

const FORMAT_LABELS = {
  portrait:  "Portrait",
  landscape: "Landscape",
  square:    "Square",
} as const;

function etr(words: number) {
  return `${Math.max(1, Math.round(words / 200))} min`;
}

export function DocCard({ item }: { item: DocCardItem }) {
  const router = useRouter();
  // Fix 1: track per-card image load errors so broken URIs fall back to the
  // letter initial instead of leaving a blank image area
  const [imgError, setImgError] = useState(false);

  const initial = item.title.trim()[0]?.toUpperCase() ?? "?";
  const author  = item.profiles;
  const showCover = !!item.cover_image_url && !imgError;

  return (
    <Pressable
      onPress={() => router.push(`/read/${item.id}`)}
      className="flex-row items-center gap-3 bg-paper border border-border rounded-2xl p-3 active:bg-paper-warm"
    >
      {/* Thumb */}
      <View className="w-12 h-14 rounded-xl bg-paper-sepia border border-border/60 items-center justify-center overflow-hidden flex-shrink-0">
        {showCover ? (
          <Image
            source={{ uri: item.cover_image_url! }}
            className="w-full h-full"
            resizeMode="cover"
            onError={() => setImgError(true)}
          />
        ) : (
          <Text className="text-lg font-medium text-ink/30">{initial}</Text>
        )}
      </View>

      {/* Info */}
      <View className="flex-1 min-w-0">
        <Text className="text-sm font-medium text-ink" numberOfLines={2} style={{ lineHeight: 18 }}>
          {item.title}
        </Text>

        {/* Author */}
        {author && (
          <AuthorRow author={author} />
        )}

        {/* Badges */}
        <View className="flex-row items-center gap-2 mt-1.5">
          <View className="px-1.5 py-0.5 bg-border/60 rounded-full">
            <Text style={{ fontSize: 10, color: "#6B6B6B" }}>
              {FORMAT_LABELS[item.format]}
            </Text>
          </View>
          <Text style={{ fontSize: 10, color: "#6B6B6B" }}>
            {etr(item.word_count)}
          </Text>
          {item.page_count > 1 && (
            <Text style={{ fontSize: 10, color: "#9B9590" }}>
              · {item.page_count}p
            </Text>
          )}
        </View>
      </View>

      <Text className="text-muted text-base flex-shrink-0">›</Text>
    </Pressable>
  );
}

// Separated so avatar image errors don't unmount the whole card
function AuthorRow({
  author,
}: {
  author: NonNullable<DocCardItem["profiles"]>;
}) {
  const [avatarError, setAvatarError] = useState(false);
  const showAvatar = !!author.avatar_url && !avatarError;
  const nameInitial = (
    author.display_name.trim()[0] ??
    author.username[0] ??
    "?"
  ).toUpperCase();

  return (
    <View className="flex-row items-center gap-1 mt-1">
      {showAvatar ? (
        <Image
          source={{ uri: author.avatar_url! }}
          style={{ width: 14, height: 14, borderRadius: 7 }}
          onError={() => setAvatarError(true)}
        />
      ) : (
        <View
          style={{
            width: 14, height: 14, borderRadius: 7,
            backgroundColor: "#E5E5E0",
            alignItems: "center", justifyContent: "center",
          }}
        >
          <Text style={{ fontSize: 7, color: "#6B6B6B" }}>{nameInitial}</Text>
        </View>
      )}
      <Text className="text-xs text-muted" numberOfLines={1} style={{ flex: 1 }}>
        {author.display_name.trim() || author.username}
      </Text>
    </View>
  );
}
