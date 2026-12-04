import { Text, View } from "react-native";
import { contentStateColors, radius, space, uiType, type ContentStateName } from "@manifest/config/tokens";
import { typeStyle, ui } from "./theme";

export type BadgeTone = ContentStateName | "neutral" | "accent";

export type BadgeProps = {
  label: string;
  tone?: BadgeTone;
};

function colorsFor(tone: BadgeTone): { bg: string; fg: string } {
  if (tone === "neutral") return { bg: ui.surfaceRaised, fg: ui.textSecondary };
  if (tone === "accent") return { bg: "rgba(212,162,76,0.14)", fg: ui.accentText };
  const c = contentStateColors[tone];
  return { bg: c.bg, fg: c.text };
}

/** Small uppercase mono pill: content state, mood or count. */
export function Badge({ label, tone = "neutral" }: BadgeProps) {
  const c = colorsFor(tone);
  return (
    <View
      style={{
        alignSelf: "flex-start",
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        backgroundColor: c.bg,
        borderRadius: radius.pill,
        paddingHorizontal: space[2] + 2,
        paddingVertical: 3,
      }}
    >
      {tone !== "neutral" && tone !== "accent" ? <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: c.fg }} /> : null}
      <Text style={[typeStyle(uiType.kicker), { color: c.fg, textTransform: "uppercase", fontSize: 10, lineHeight: 14 }]}>{label}</Text>
    </View>
  );
}
