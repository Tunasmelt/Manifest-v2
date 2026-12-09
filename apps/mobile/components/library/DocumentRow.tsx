import { Pressable, Text, View } from "react-native";
import { Badge, type BadgeTone } from "@manifest/ui";

export type DocumentRowProps = {
  title: string;
  format?: "portrait" | "landscape" | "square";
  contentState?: "private" | "draft" | "public";
  scheduled?: boolean;
  meta: string;
  onPress: () => void;
  /** Extra label, e.g. a collaborator role. */
  role?: string;
};

const SHAPE = {
  portrait: "h-[52px] w-[38px]",
  landscape: "h-[34px] w-[48px]",
  square: "h-[44px] w-[44px]",
} as const;

const STATE_LABEL = { private: "Private", draft: "Draft", public: "Public", scheduled: "Scheduled" } as const;

/** One document in a list: page-shaped glyph, title, meta and content-state pill. */
export function DocumentRow({ title, format = "portrait", contentState, scheduled, meta, onPress, role }: DocumentRowProps) {
  const state: BadgeTone | null = scheduled ? "scheduled" : contentState ?? null;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${meta}${state ? `. ${STATE_LABEL[state as keyof typeof STATE_LABEL]}` : ""}`}
      className="flex-row items-center gap-4 border-b border-line py-4 active:opacity-70"
    >
      <View className="w-12 items-center">
        <View className={`${SHAPE[format]} rounded-[3px] border border-line-strong bg-raised p-1.5`}>
          <View className="mb-1 h-[2px] w-3/4 bg-content-muted" />
          <View className="mb-1 h-[2px] w-full bg-line-strong" />
          <View className="h-[2px] w-2/3 bg-line-strong" />
        </View>
      </View>
      <View className="min-w-0 flex-1">
        <Text className="font-display text-[18px] leading-[23px] text-content" numberOfLines={2}>
          {title || "Untitled"}
        </Text>
        <Text className="mt-1 font-sans text-[13px] text-content-muted" numberOfLines={1}>
          {meta}
        </Text>
      </View>
      <View className="items-end gap-1.5">
        {state ? <Badge label={STATE_LABEL[state as keyof typeof STATE_LABEL]} tone={state} /> : null}
        {role ? <Badge label={role} tone="neutral" /> : null}
      </View>
    </Pressable>
  );
}

export function relativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const min = Math.round(diff / 60_000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  if (d < 30) return `${d} d ago`;
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export function SectionHeader({ label, count }: { label: string; count?: number }) {
  return (
    <View className="flex-row items-baseline justify-between border-b border-line pb-3 pt-6">
      <Text accessibilityRole="header" className="font-mono text-[11px] uppercase tracking-[1.5px] text-content-muted">
        {label}
      </Text>
      {count != null ? <Text className="font-mono text-[11px] text-content-muted">{count}</Text> : null}
    </View>
  );
}
