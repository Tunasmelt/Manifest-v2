import { Text, View } from "react-native";
import { space, uiType } from "@manifest/config/tokens";
import { Button } from "./Button.native";
import { typeStyle, ui } from "./theme";

export type EmptyStateProps = {
  kicker?: string;
  title: string;
  body?: string;
  actionLabel?: string;
  onAction?: () => void;
  /** A short glyph or mark shown above the title. */
  mark?: string;
};

export function EmptyState({ kicker, title, body, actionLabel, onAction, mark = "❦" }: EmptyStateProps) {
  return (
    <View style={{ alignItems: "center", paddingVertical: space[9], paddingHorizontal: space[6], gap: space[3] }}>
      <Text style={{ color: ui.accent, fontSize: 28, marginBottom: space[1] }} accessibilityElementsHidden importantForAccessibility="no">
        {mark}
      </Text>
      {kicker ? (
        <Text style={[typeStyle(uiType.kicker), { color: ui.textMuted, textTransform: "uppercase" }]}>{kicker}</Text>
      ) : null}
      <Text accessibilityRole="header" style={[typeStyle(uiType.title), { color: ui.text, textAlign: "center" }]}>
        {title}
      </Text>
      {body ? <Text style={[typeStyle(uiType.body), { color: ui.textSecondary, textAlign: "center", maxWidth: 300 }]}>{body}</Text> : null}
      {actionLabel && onAction ? (
        <View style={{ marginTop: space[3] }}>
          <Button label={actionLabel} onPress={onAction} />
        </View>
      ) : null}
    </View>
  );
}
