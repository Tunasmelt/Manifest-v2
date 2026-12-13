import { useEffect, useRef } from "react";
import { AccessibilityInfo, Animated, View, type DimensionValue, type StyleProp, type ViewStyle } from "react-native";
import { loading } from "@manifest/config/interaction";
import { radius, space } from "@manifest/config/tokens";
import { ui } from "./theme";

export type SkeletonProps = {
  width?: DimensionValue;
  height?: number;
  rounded?: keyof typeof radius;
  style?: StyleProp<ViewStyle>;
};

/** Loading placeholder that pulses gently; holds still under reduced motion. */
export function Skeleton({ width = "100%", height = 14, rounded = "sm", style }: SkeletonProps) {
  const pulse = useRef(new Animated.Value(0.5)).current;
  useEffect(() => {
    let loop: Animated.CompositeAnimation | null = null;
    let cancelled = false;
    void AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (reduce || cancelled) return;
      loop = Animated.loop(
        Animated.sequence([
          Animated.timing(pulse, { toValue: 1, duration: loading.skeletonCycleMs / 2, useNativeDriver: true }),
          Animated.timing(pulse, { toValue: 0.5, duration: loading.skeletonCycleMs / 2, useNativeDriver: true }),
        ]),
      );
      loop.start();
    });
    return () => {
      cancelled = true;
      loop?.stop();
    };
  }, [pulse]);
  return (
    <Animated.View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[{ width, height, borderRadius: radius[rounded], backgroundColor: ui.surfaceRaised, opacity: pulse }, style]}
    />
  );
}

/** A document-card-shaped placeholder for lists. */
export function SkeletonCard() {
  return (
    <View
      accessibilityLabel="Loading"
      style={{ backgroundColor: ui.surface, borderColor: ui.border, borderWidth: 1, borderRadius: radius.lg, padding: space[4], gap: space[3] }}
    >
      <Skeleton width={72} height={10} />
      <Skeleton width="80%" height={20} />
      <Skeleton width="55%" height={12} />
    </View>
  );
}
