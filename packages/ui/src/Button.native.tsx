import { Pressable, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { Spinner } from "./Spinner.native";
import { useLoadingIndicator } from "./useLoadingIndicator";
import { brand, radius, space, touchTarget, uiType } from "@manifest/config/tokens";
import { typeStyle, ui, usePressed } from "./theme";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export type ButtonSize = "sm" | "md" | "lg";

export type ButtonProps = {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  disabled?: boolean;
  loading?: boolean;
  /** A short glyph shown before the label. */
  icon?: string;
  fullWidth?: boolean;
  accessibilityHint?: string;
  style?: StyleProp<ViewStyle>;
};

const fill: Record<ButtonVariant, { bg: string; pressed: string; border: string; fg: string }> = {
  primary: { bg: brand.gold, pressed: brand.goldPressed, border: brand.gold, fg: ui.onAccent },
  secondary: { bg: "transparent", pressed: ui.surfaceRaised, border: ui.borderStrong, fg: ui.text },
  ghost: { bg: "transparent", pressed: ui.surfaceRaised, border: "transparent", fg: ui.accentText },
  danger: { bg: ui.dangerFill, pressed: "#83321F", border: ui.dangerFill, fg: ui.onDanger },
};

const height: Record<ButtonSize, number> = { sm: 36, md: touchTarget + 4, lg: 56 };

export function Button({
  label,
  onPress,
  variant = "primary",
  size = "md",
  disabled = false,
  loading = false,
  icon,
  fullWidth = false,
  accessibilityHint,
  style,
}: ButtonProps) {
  const f = fill[variant];
  const { pressed, onPressIn, onPressOut } = usePressed();
  const inactive = disabled || loading;
  // Spinner only after 150 ms, held 400 ms; the label keeps the button's width meanwhile.
  const busy = useLoadingIndicator(loading).visible;
  // Small buttons keep a 44 px hit area through hitSlop.
  const slop = Math.max(0, (touchTarget - height[size]) / 2);
  return (
    <Pressable
      onPress={onPress}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      disabled={inactive}
      hitSlop={slop}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: inactive, busy: loading }}
      {...(accessibilityHint ? { accessibilityHint } : {})}
      style={[{ alignSelf: fullWidth ? "stretch" : "flex-start" }, style]}
    >
      <View
        style={{
          minHeight: height[size],
          paddingHorizontal: size === "sm" ? space[3] : size === "lg" ? space[6] : space[5],
          borderRadius: size === "sm" ? radius.md : radius.lg,
          backgroundColor: pressed ? f.pressed : f.bg,
          borderWidth: 1,
          borderColor: f.border,
          alignItems: "center",
          justifyContent: "center",
          opacity: disabled ? 0.4 : 1,
          transform: [{ scale: pressed ? 0.98 : 1 }],
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: space[2], opacity: busy ? 0 : 1 }}>
          {icon ? <Text style={{ color: f.fg, fontSize: size === "lg" ? 17 : 15 }}>{icon}</Text> : null}
          <Text style={[typeStyle(size === "lg" ? uiType.heading : uiType.bodyMedium), { color: f.fg }]}>{label}</Text>
        </View>
        {busy ? (
          <View style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, alignItems: "center", justifyContent: "center" }}>
            <Spinner size={size === "sm" ? 14 : 18} color={f.fg} />
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}
