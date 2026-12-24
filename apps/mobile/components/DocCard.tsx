import { useState } from "react";
import { View, Text, Image, Pressable } from "react-native";
import { useRouter } from "expo-router";
import { Avatar } from "@manifest/ui";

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

/** Thumbnail aspect follows the document's format. */
const THUMB_SIZE = {
  portrait:  "h-[68px] w-[50px]",
  landscape: "h-[44px] w-[62px]",
  square:    "h-[56px] w-[56px]",
} as const;

function etr(words: number) {
  return `${Math.max(1, Math.round(words / 200))} min`;
}

export function DocCard({ item }: { item: DocCardItem }) {
  const router = useRouter();
  // Track per-card image load errors so broken URIs fall back to the initial.
  const [imgError, setImgError] = useState(false);

  const initial = item.title.trim()[0]?.toUpperCase() ?? "?";
  const author  = item.profiles;
  const showCover = !!item.cover_image_url && !imgError;
  const authorName = author ? author.display_name.trim() || author.username : null;

  return (
    <View className="border-b border-line py-4">
      {author && authorName ? (
        <Pressable accessibilityRole="button" accessibilityLabel={`View author ${authorName}`}
          onPress={() => router.push({ pathname: "/author/[key]", params: { key: author.username } })}
          style={{ minHeight: 44, paddingLeft: 78 }} className="flex-row items-center gap-2">
          <Avatar name={authorName} uri={author.avatar_url} size={18} />
          <Text className="flex-1 font-sans text-[12px] text-content-muted" numberOfLines={1}>{authorName}</Text>
        </Pressable>
      ) : null}
    <Pressable
      onPress={() => router.push(`/read/${item.id}`)}
      accessibilityRole="button"
      accessibilityLabel={`${item.title}${authorName ? `, by ${authorName}` : ""}, ${etr(item.word_count)} read`}
      className="min-h-touch flex-row items-center gap-4 active:opacity-70"
    >
      {/* Page-shaped thumbnail */}
      <View className="w-[62px] items-center">
        <View className={`${THUMB_SIZE[item.format]} items-center justify-center overflow-hidden rounded-sm border border-line bg-tone-sepia`}>
          {showCover ? (
            <Image
              source={{ uri: item.cover_image_url! }}
              className="h-full w-full"
              resizeMode="cover"
              onError={() => setImgError(true)}
            />
          ) : (
            <Text className="font-display text-[22px] text-tone-sepia-muted">{initial}</Text>
          )}
        </View>
      </View>

      <View className="min-w-0 flex-1">
        <Text className="font-display text-[18px] leading-[23px] text-content" numberOfLines={2}>
          {item.title}
        </Text>
        <Text className="mt-1.5 font-mono text-[10px] uppercase tracking-[1px] text-content-muted">
          {FORMAT_LABELS[item.format]} · {etr(item.word_count)}
          {item.page_count > 1 ? ` · ${item.page_count} pages` : ""}
        </Text>
      </View>
    </Pressable>
    </View>
  );
}
