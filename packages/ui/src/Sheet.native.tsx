import { useEffect, useRef, useState, type ReactNode } from "react";
import { Animated, Modal, Pressable, Text, View } from "react-native";
import { elevation, motion, radius, space, uiType } from "@manifest/config/tokens";
import { easing, typeStyle, ui, useReduceMotion } from "./theme";

export type SheetProps = {
  visible: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
  /** Bottom inset (safe area) added under the content. */
  bottomInset?: number;
};

/**
 * Bottom sheet: slides up over a scrim; tapping the scrim or Back closes it.
 * Under reduce motion it fades in place instead of sliding.
 */
export function Sheet({ visible, onClose, title, children, bottomInset = 0 }: SheetProps) {
  const [mounted, setMounted] = useState(visible);
  const progress = useRef(new Animated.Value(visible ? 1 : 0)).current;
  const reduceMotion = useReduceMotion();

  useEffect(() => {
    if (visible) setMounted(true);
    Animated.timing(progress, {
      toValue: visible ? 1 : 0,
      duration: reduceMotion ? motion.duration.fast : motion.duration.sheet,
      easing: visible ? easing.enter : easing.exit,
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished && !visible) setMounted(false);
    });
  }, [visible, progress, reduceMotion]);

  if (!mounted) return null;
  return (
    <Modal transparent visible statusBarTranslucent animationType="none" onRequestClose={onClose}>
      <Animated.View style={{ flex: 1, backgroundColor: ui.scrim, opacity: progress }}>
        <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" />
      </Animated.View>
      <Animated.View
        accessibilityViewIsModal
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: ui.surfaceRaised,
          borderTopLeftRadius: radius.xl,
          borderTopRightRadius: radius.xl,
          borderTopWidth: 1,
          borderColor: ui.border,
          paddingHorizontal: space[5],
          paddingTop: space[3],
          paddingBottom: space[6] + bottomInset,
          shadowColor: elevation.high.shadowColor,
          shadowOpacity: elevation.high.shadowOpacity,
          shadowRadius: elevation.high.shadowRadius,
          elevation: elevation.high.elevation,
          opacity: reduceMotion ? progress : 1,
          transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [reduceMotion ? 0 : 480, 0] }) }],
        }}
      >
        <View style={{ alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: ui.borderStrong, marginBottom: space[4] }} />
        {title ? (
          <Text accessibilityRole="header" style={[typeStyle(uiType.title), { color: ui.text, marginBottom: space[4] }]}>
            {title}
          </Text>
        ) : null}
        {children}
      </Animated.View>
    </Modal>
  );
}
