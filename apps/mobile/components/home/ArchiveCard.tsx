import { View, Text } from "react-native";
import { useRouter } from "expo-router";
import { Badge, Button, Card } from "@manifest/ui";

export type ArchiveDoc = {
  id:            string;
  title:         string;
  word_count:    number;
  content_state: "private" | "draft" | "public";
  created_at:    string;
  format:        "portrait" | "landscape" | "square";
};

type Props = {
  doc:       ArchiveDoc;
  label:     string;   // e.g. "ONE YEAR AGO" | "UNFINISHED" | "FROM YOUR ARCHIVE"
  firstLine: string;   // first text line from the page content, may be empty
};

const STATE_LABEL: Record<ArchiveDoc["content_state"], string> = {
  private: "Private",
  draft: "Draft",
  public: "Public",
};

/** Format word count for display: "1,234 words" */
function fmtWords(n: number): string {
  if (n === 0) return "empty";
  return `${n.toLocaleString()} ${n === 1 ? "word" : "words"}`;
}

/** Format creation date for the kicker, e.g. "MAY 7, 2024" */
function fmtDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", {
    month: "short",
    day:   "numeric",
    year:  "numeric",
  }).toUpperCase();
}

/** Archive card (DESIGN.md FEAT-013): oxblood, "Continue →" and "Read it". */
export function ArchiveCard({ doc, label, firstLine }: Props) {
  const router = useRouter();

  return (
    <View className="mx-5 mb-5">
      <Card tone="oxblood" padded={false}>
        <View className="p-5">
          <Text className="font-mono text-[11px] uppercase tracking-[1.4px] text-content" numberOfLines={1}>
            <Text className="text-gold">✦ </Text>
            {label} · {fmtDate(doc.created_at)}
          </Text>
          <Text className="mt-3 font-display-italic text-[24px] leading-[30px] text-content" numberOfLines={2}>
            {doc.title}
          </Text>
          {!!firstLine && (
            <Text className="mt-2 font-serif-italic text-[15px] leading-[23px] text-content-2" numberOfLines={2}>
              “{firstLine}”
            </Text>
          )}
          <View className="mb-5 mt-4 flex-row items-center gap-3">
            <Text className="font-mono text-[11px] uppercase tracking-[1px] text-content-2">{fmtWords(doc.word_count)}</Text>
            <Badge label={STATE_LABEL[doc.content_state]} tone={doc.content_state} />
          </View>
          <View className="flex-row gap-3">
            <Button label="Continue →" onPress={() => router.push(`/editor/${doc.id}`)} style={{ flex: 1 }} />
            <Button label="Read it" variant="secondary" onPress={() => router.push(`/read/${doc.id}`)} style={{ flex: 1 }} />
          </View>
        </View>
      </Card>
    </View>
  );
}
