import type { ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import { space, uiType } from "@manifest/config/tokens";
import { typeStyle, ui, usePressed } from "./theme";

export type ListRowProps = {
  title: string;
  subtitle?: string;
  leading?: ReactNode;
  trailing?: ReactNode;
  /** Shows a chevron when the row navigates. */
  chevron?: boolean;
  onPress?: () => void;
  destructive?: boolean;
  divider?: boolean;
};

export function ListRow({ title, subtitle, leading, trailing, chevron, onPress, destructive, divider = true }: ListRowProps) {
  const body = (
    <>
      {leading ? <View style={{ alignItems: "center", justifyContent: "center" }}>{leading}</View> : null}
      <View style={{ flex: 1, gap: 2 }}>
        <Text numberOfLines={1} style={[typeStyle(uiType.bodyMedium), { color: destructive ? ui.danger : ui.text }]}>
          {title}
        </Text>
        {subtitle ? (
          <Text numberOfLines={2} style={[typeStyle(uiType.caption), { color: ui.textMuted }]}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {trailing}
      {chevron ? <Text style={{ color: ui.textMuted, fontSize: 20, marginLeft: space[1] }}>›</Text> : null}
    </>
  );
  const { pressed, onPressIn, onPressOut } = usePressed();
  const rowStyle = {
    minHeight: 56,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: space[3],
    paddingVertical: space[3],
    borderBottomWidth: divider ? 1 : 0,
    borderBottomColor: ui.border,
  };
  if (!onPress) return <View style={rowStyle}>{body}</View>;
  return (
    <Pressable
      onPress={onPress}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      accessibilityRole="button"
      accessibilityLabel={subtitle ? `${title}, ${subtitle}` : title}
      style={[rowStyle, pressed ? { opacity: 0.7 } : null]}
    >
      {body}
    </Pressable>
  );
}
