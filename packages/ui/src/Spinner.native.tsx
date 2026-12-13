import { useEffect, useRef } from "react";
import { Animated, Easing, View } from "react-native";
import { loading } from "@manifest/config/interaction";
import { brand } from "@manifest/config/tokens";
import { useReduceMotion } from "./theme";

export type SpinnerProps = { size?: number; color?: string; label?: string };

/** Small gold arc for short, unknown waits. Keeps turning under reduced motion, at half speed. */
export function Spinner({ size = 18, color = brand.gold, label }: SpinnerProps) {
  const reduce = useReduceMotion();
  const turn = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    turn.setValue(0);
    const loop = Animated.loop(
      Animated.timing(turn, {
        toValue: 1,
        duration: reduce ? loading.spinnerCycleMs * 2 : loading.spinnerCycleMs,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [reduce, turn]);
  const rotate = turn.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] });
  return (
    <View
      {...(label ? { accessible: true, accessibilityRole: "progressbar" as const, accessibilityLabel: label } : { accessibilityElementsHidden: true, importantForAccessibility: "no-hide-descendants" as const })}
      style={{ width: size, height: size }}
    >
      <Animated.View
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          borderWidth: 2,
          borderColor: "rgba(212,162,76,0.22)",
          borderTopColor: color,
          transform: [{ rotate }],
        }}
      />
    </View>
  );
}
