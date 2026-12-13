import { useRef, type ReactNode } from "react";
import { Animated, Pressable, type PressableProps, type StyleProp, type ViewStyle } from "react-native";
import { press } from "@manifest/config/interaction";
import { touchTarget } from "@manifest/config/tokens";
import { easing, useReduceMotion } from "./theme";

export type PressableScaleProps = Omit<PressableProps, "style" | "children"> & {
  children: ReactNode;
  /** "sm" for chips and icon buttons, which move a little more. */
  size?: "md" | "sm";
  style?: StyleProp<ViewStyle>;
};

/**
 * Any tappable surface that should answer the finger: scales to 0.97 on press-in
 * (120 ms), springs back on release (180 ms). Still under reduced motion.
 */
export function PressableScale({ children, size = "md", style, onPressIn, onPressOut, hitSlop, ...rest }: PressableScaleProps) {
  const reduce = useReduceMotion();
  const scale = useRef(new Animated.Value(1)).current;
  const to = (value: number, ms: number) =>
    Animated.timing(scale, { toValue: value, duration: ms, easing: easing.enter, useNativeDriver: true }).start();
  return (
    <Pressable
      {...rest}
      hitSlop={hitSlop ?? (size === "sm" ? 8 : 0)}
      onPressIn={(e) => {
        if (!reduce) to(size === "sm" ? press.scaleSmall : press.scale, press.inMs);
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        if (!reduce) to(1, press.outMs);
        onPressOut?.(e);
      }}
    >
      <Animated.View style={[{ minHeight: size === "sm" ? undefined : touchTarget, transform: [{ scale }] }, style]}>{children}</Animated.View>
    </Pressable>
  );
}
