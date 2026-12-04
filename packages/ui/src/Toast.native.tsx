import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Animated, Text, View } from "react-native";
import { elevation, motion, radius, space, uiType } from "@manifest/config/tokens";
import { easing, typeStyle, ui } from "./theme";

export type ToastTone = "neutral" | "success" | "danger";
type ToastItem = { id: number; message: string; tone: ToastTone };
type ToastApi = { show: (message: string, tone?: ToastTone) => void };

const ToastContext = createContext<ToastApi | null>(null);

export function useToast(): ToastApi {
  const api = useContext(ToastContext);
  if (!api) throw new Error("useToast must be used inside ToastProvider");
  return api;
}

const dot: Record<ToastTone, string> = { neutral: ui.accent, success: ui.success, danger: ui.danger };

/** Holds one toast at a time at the bottom of the screen, above the tab bar. */
export function ToastProvider({ children, bottomOffset = 96 }: { children: ReactNode; bottomOffset?: number }) {
  const [item, setItem] = useState<ToastItem | null>(null);
  const progress = useRef(new Animated.Value(0)).current;
  const nextId = useRef(0);

  const show = useCallback((message: string, tone: ToastTone = "neutral") => {
    nextId.current += 1;
    setItem({ id: nextId.current, message, tone });
  }, []);

  useEffect(() => {
    if (!item) return;
    progress.setValue(0);
    Animated.timing(progress, { toValue: 1, duration: motion.duration.base, easing: easing.enter, useNativeDriver: true }).start();
    const timer = setTimeout(() => {
      Animated.timing(progress, { toValue: 0, duration: motion.duration.base, easing: easing.exit, useNativeDriver: true }).start(
        ({ finished }) => finished && setItem((cur) => (cur?.id === item.id ? null : cur)),
      );
    }, motion.duration.toast);
    return () => clearTimeout(timer);
  }, [item, progress]);

  const api = useMemo(() => ({ show }), [show]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      {item ? (
        <Animated.View
          pointerEvents="none"
          accessibilityLiveRegion="polite"
          style={{
            position: "absolute",
            left: space[4],
            right: space[4],
            bottom: bottomOffset,
            opacity: progress,
            transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }],
          }}
        >
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: space[3],
              backgroundColor: ui.surfaceRaised,
              borderColor: ui.borderStrong,
              borderWidth: 1,
              borderRadius: radius.lg,
              paddingHorizontal: space[4],
              paddingVertical: space[3],
              shadowColor: elevation.mid.shadowColor,
              shadowOpacity: elevation.mid.shadowOpacity,
              shadowRadius: elevation.mid.shadowRadius,
              elevation: elevation.mid.elevation,
            }}
          >
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: dot[item.tone] }} />
            <Text style={[typeStyle(uiType.body), { color: ui.text, flex: 1 }]}>{item.message}</Text>
          </View>
        </Animated.View>
      ) : null}
    </ToastContext.Provider>
  );
}
