import { Text, View } from "react-native";
import { fonts, palette } from "@manifest/config/tokens";

const ui = palette.dark;

/**
 * FEAT-048: a page holding flow content shows as read-only paragraphs on mobile
 * until the mobile flowing page editor (FEAT-047) exists.
 */
export function FlowPageNotice({ paragraphs, showNote = true, textColor = ui.text, mutedColor = ui.textMuted, fontSize = 17 }: {
  paragraphs: string[];
  showNote?: boolean;
  textColor?: string;
  mutedColor?: string;
  fontSize?: number;
}) {
  return <View style={{ gap: 14 }}>
    {showNote && <Text accessibilityRole="text" style={{ color: mutedColor, fontFamily: fonts.sans, fontSize: 14, lineHeight: 20 }}>
      This page uses flowing text. Edit it in the web editor; it is read-only here.
    </Text>}
    {paragraphs.length === 0
      ? <Text style={{ color: mutedColor, fontFamily: fonts.sans, fontSize: 14 }}>No text on this page.</Text>
      : paragraphs.map((text, index) => <Text key={index} selectable style={{ color: textColor, fontFamily: fonts.serif, fontSize, lineHeight: Math.round(fontSize * 1.6) }}>{text}</Text>)}
  </View>;
}
