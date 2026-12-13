import { useEffect, useRef, type ReactNode } from "react";
import { Animated, type StyleProp, type ViewStyle } from "react-native";
import { stagger, staggerDelay } from "@manifest/config/interaction";
import { easing, useReduceMotion } from "./theme";

export type FadeInProps = {
  children: ReactNode;
  /** Position in a list; entry is staggered 40 ms per item, capped at 6 items. */
  index?: number;
  style?: StyleProp<ViewStyle>;
};

/** Entrance for list items and content replacing a placeholder: fade and a 6 px rise. Fade only under reduced motion. */
export function FadeIn({ children, index = 0, style }: FadeInProps) {
  const reduce = useReduceMotion();
  const progress = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(progress, {
      toValue: 1,
      duration: stagger.enterMs,
      delay: reduce ? 0 : staggerDelay(index),
      easing: easing.enter,
      useNativeDriver: true,
    }).start();
  }, [index, progress, reduce]);
  const translateY = progress.interpolate({ inputRange: [0, 1], outputRange: [reduce ? 0 : stagger.riseY, 0] });
  return <Animated.View style={[{ opacity: progress, transform: [{ translateY }] }, style]}>{children}</Animated.View>;
}
