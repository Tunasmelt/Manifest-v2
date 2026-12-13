import { useEffect, useRef, useState } from "react";
import { Animated, Easing, View } from "react-native";
import { duration, loading } from "@manifest/config/interaction";
import { brand } from "@manifest/config/tokens";
import { easing, ui, useReduceMotion } from "./theme";

export type ProgressBarProps = {
  /** 0–1 when progress is known; omit for an indeterminate sweep. */
  value?: number;
  label: string;
  height?: number;
};

/** Gold progress strip. Determinate fills smoothly; indeterminate sweeps, or breathes under reduced motion. */
export function ProgressBar({ value, label, height = 2 }: ProgressBarProps) {
  const known = typeof value === "number" && Number.isFinite(value);
  const clamped = known ? Math.min(1, Math.max(0, value)) : 0;
  const reduce = useReduceMotion();
  const [width, setWidth] = useState(0);
  const fill = useRef(new Animated.Value(clamped)).current;
  const sweep = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!known) return;
    Animated.timing(fill, { toValue: clamped, duration: duration.pageTurn, easing: easing.standard, useNativeDriver: true }).start();
  }, [clamped, fill, known]);

  useEffect(() => {
    if (known) return;
    sweep.setValue(0);
    const loop = Animated.loop(
      reduce
        ? Animated.sequence([
            Animated.timing(sweep, { toValue: 1, duration: loading.progressCycleMs / 2, useNativeDriver: true }),
            Animated.timing(sweep, { toValue: 0, duration: loading.progressCycleMs / 2, useNativeDriver: true }),
          ])
        : Animated.timing(sweep, { toValue: 1, duration: loading.progressCycleMs, easing: Easing.bezier(0.2, 0, 0, 1), useNativeDriver: true }),
    );
    loop.start();
    return () => loop.stop();
  }, [known, reduce, sweep]);

  const barStyle = known
    ? { width, transform: [{ translateX: fill.interpolate({ inputRange: [0, 1], outputRange: [-width, 0] }) }] }
    : reduce
      ? { width, opacity: sweep.interpolate({ inputRange: [0, 1], outputRange: [0.35, 1] }) }
      : { width: width * 0.4, transform: [{ translateX: sweep.interpolate({ inputRange: [0, 1], outputRange: [-width * 0.4, width] }) }] };

  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      {...(known ? { accessibilityValue: { min: 0, max: 100, now: Math.round(clamped * 100) } } : {})}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={{ height, borderRadius: height, backgroundColor: ui.border, overflow: "hidden" }}
    >
      {width > 0 ? <Animated.View style={[{ height, borderRadius: height, backgroundColor: brand.gold }, barStyle]} /> : null}
    </View>
  );
}
