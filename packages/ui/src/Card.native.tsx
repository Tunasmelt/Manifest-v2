import type { ReactNode } from "react";
import { Pressable, View, type StyleProp, type ViewStyle } from "react-native";
import { brand, elevation, radius, space } from "@manifest/config/tokens";
import { ui, usePressed } from "./theme";

export type CardTone = "surface" | "raised" | "outline" | "oxblood";

export type CardProps = {
  children: ReactNode;
  tone?: CardTone;
  onPress?: () => void;
  accessibilityLabel?: string;
  padded?: boolean;
  style?: StyleProp<ViewStyle>;
};

const toneStyle: Record<CardTone, ViewStyle> = {
  surface: { backgroundColor: ui.surface, borderColor: ui.border },
  raised: {
    backgroundColor: ui.surfaceRaised,
    borderColor: ui.border,
    shadowColor: elevation.low.shadowColor,
    shadowOpacity: elevation.low.shadowOpacity,
    shadowRadius: elevation.low.shadowRadius,
    shadowOffset: { width: 0, height: elevation.low.shadowOffsetY },
    elevation: elevation.low.elevation,
  },
  outline: { backgroundColor: "transparent", borderColor: ui.borderStrong },
  oxblood: { backgroundColor: brand.oxblood, borderColor: "rgba(242,237,227,0.12)" },
};

export function Card({ children, tone = "surface", onPress, accessibilityLabel, padded = true, style }: CardProps) {
  const { pressed, onPressIn, onPressOut } = usePressed();
  const base: ViewStyle = {
    borderRadius: radius.lg,
    borderWidth: 1,
    padding: padded ? space[4] : 0,
    overflow: "hidden",
    ...toneStyle[tone],
  };
  if (!onPress) return <View style={[base, style]}>{children}</View>;
  return (
    <Pressable
      onPress={onPress}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      accessibilityRole="button"
      {...(accessibilityLabel ? { accessibilityLabel } : {})}
      style={[base, pressed ? { opacity: 0.85, transform: [{ scale: 0.99 }] } : null, style]}
    >
      {children}
    </Pressable>
  );
}
