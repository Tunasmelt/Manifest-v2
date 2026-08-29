import { View, Text, Pressable } from "react-native";
import { useRouter } from "expo-router";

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

const STATE_BADGE: Record<ArchiveDoc["content_state"], { label: string; bg: string; fg: string }> = {
  private:  { label: "PRIVATE",   bg: "rgba(138,130,117,0.25)", fg: "#A89F8E" },
  draft:    { label: "DRAFT",     bg: "rgba(122,148,114,0.25)", fg: "#A8C29F" },
  public:   { label: "PUBLISHED", bg: "rgba(199,90,58,0.25)",   fg: "#E08263" },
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

export function ArchiveCard({ doc, label, firstLine }: Props) {
  const router = useRouter();
  const badge  = STATE_BADGE[doc.content_state];

  return (
    // Outer container — oxblood gradient faked with layered Views
    <View
      style={{
        marginHorizontal: 20,
        marginBottom:     20,
        borderRadius:     18,
        overflow:         "hidden",
        borderWidth:      1,
        borderColor:      "rgba(212,162,76,0.30)",
      }}
    >
      {/* Base colour layer */}
      <View style={{ backgroundColor: "#7A2E26", padding: 20 }}>
        {/* Darkening overlay at bottom for gradient feel */}
        <View
          style={{
            position:        "absolute",
            bottom:          0,
            left:            0,
            right:           0,
            height:          80,
            backgroundColor: "#14110F",
            opacity:         0.35,
          }}
          pointerEvents="none"
        />

        {/* ── Kicker ──────────────────────────────────────────────────── */}
        <Text
          style={{
            fontSize:      10,
            fontWeight:    "600",
            color:         "#D4A24C",
            letterSpacing: 1.4,
            textTransform: "uppercase",
            marginBottom:  10,
            fontFamily:    "monospace",
          }}
          numberOfLines={1}
        >
          {label} · {fmtDate(doc.created_at)}
        </Text>

        {/* ── Title ───────────────────────────────────────────────────── */}
        <Text
          style={{
            fontSize:    20,
            fontWeight:  "600",
            color:       "#F5EDD8",
            lineHeight:  26,
            marginBottom: firstLine ? 8 : 14,
            fontStyle:   "italic",
          }}
          numberOfLines={2}
        >
          {doc.title}
        </Text>

        {/* ── First line excerpt ───────────────────────────────────────── */}
        {!!firstLine && (
          <Text
            style={{
              fontSize:    13,
              color:       "rgba(245,237,216,0.55)",
              lineHeight:  19,
              marginBottom: 14,
            }}
            numberOfLines={2}
          >
            {firstLine}
          </Text>
        )}

        {/* ── Meta row: word count + state badge ──────────────────────── */}
        <View
          style={{
            flexDirection:  "row",
            alignItems:     "center",
            gap:             8,
            marginBottom:   18,
          }}
        >
          <Text style={{ fontSize: 11, color: "rgba(245,237,216,0.45)" }}>
            {fmtWords(doc.word_count)}
          </Text>

          <View
            style={{
              paddingHorizontal: 7,
              paddingVertical:   2,
              backgroundColor:   badge.bg,
              borderRadius:      99,
            }}
          >
            <Text style={{ fontSize: 9.5, color: badge.fg, letterSpacing: 0.6, fontWeight: "600" }}>
              {badge.label}
            </Text>
          </View>
        </View>

        {/* ── CTA buttons ─────────────────────────────────────────────── */}
        <View style={{ flexDirection: "row", gap: 10 }}>
          {/* Continue this → editor */}
          <Pressable
            onPress={() => router.push(`/editor/${doc.id}`)}
            style={({ pressed }) => ({
              flex:            1,
              paddingVertical: 10,
              borderRadius:    10,
              alignItems:      "center",
              backgroundColor: pressed ? "#A8803B" : "#D4A24C",
            })}
          >
            <Text style={{ fontSize: 13, fontWeight: "700", color: "#14110F" }}>
              Continue →
            </Text>
          </Pressable>

          {/* Read it → reader */}
          <Pressable
            onPress={() => router.push(`/read/${doc.id}`)}
            style={({ pressed }) => ({
              flex:            1,
              paddingVertical: 10,
              borderRadius:    10,
              alignItems:      "center",
              backgroundColor: pressed
                ? "rgba(245,237,216,0.15)"
                : "rgba(245,237,216,0.08)",
              borderWidth:     1,
              borderColor:     "rgba(245,237,216,0.20)",
            })}
          >
            <Text style={{ fontSize: 13, fontWeight: "500", color: "#F5EDD8" }}>
              Read
            </Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}
