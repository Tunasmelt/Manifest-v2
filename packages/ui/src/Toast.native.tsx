import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Animated, AppState, Pressable, Text, View } from "react-native";
import { duration, feedback } from "@manifest/config/interaction";
import { brand, elevation, radius, space, touchTarget, uiType } from "@manifest/config/tokens";
import { easing, typeStyle, ui, useReduceMotion } from "./theme";

export type ToastTone = "neutral" | "success" | "danger";
export type ToastAction = { label: string; onAction: () => void };
type ToastItem = { id: number; message: string; tone: ToastTone; action?: ToastAction };
type ToastApi = {
  /** Replaces any current toast. Errors stay until dismissed; toasts with an action (Undo, Retry) stay longer. */
  show: (message: string, tone?: ToastTone, action?: ToastAction) => void;
  dismiss: () => void;
};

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
  const reduce = useReduceMotion();

  const show = useCallback((message: string, tone: ToastTone = "neutral", action?: ToastAction) => {
    nextId.current += 1;
    setItem({ id: nextId.current, message, tone, ...(action ? { action } : {}) });
  }, []);

  const leave = useCallback(
    (id: number) => {
      Animated.timing(progress, { toValue: 0, duration: duration.exit, easing: easing.exit, useNativeDriver: true }).start(
        ({ finished }) => finished && setItem((cur) => (cur?.id === id ? null : cur)),
      );
    },
    [progress],
  );

  const current = useRef<ToastItem | null>(null);
  current.current = item;
  const dismiss = useCallback(() => {
    if (current.current) leave(current.current.id);
  }, [leave]);

  useEffect(() => {
    if (!item) return;
    progress.setValue(0);
    Animated.timing(progress, { toValue: 1, duration: duration.base, easing: easing.enter, useNativeDriver: true }).start();
    if (item.tone === "danger" && !feedback.errorAutoDismiss) return;
    // The timer pauses while the app is in the background.
    let remaining = item.action ? feedback.toastWithActionMs : feedback.toastMs;
    let started = Date.now();
    let timer: ReturnType<typeof setTimeout> | undefined = setTimeout(() => leave(item.id), remaining);
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        if (timer) return;
        started = Date.now();
        timer = setTimeout(() => leave(item.id), Math.max(0, remaining));
      } else if (timer) {
        clearTimeout(timer);
        timer = undefined;
        remaining -= Date.now() - started;
      }
    });
    return () => {
      if (timer) clearTimeout(timer);
      sub.remove();
    };
  }, [item, leave, progress]);

  const api = useMemo(() => ({ show, dismiss }), [show, dismiss]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      {item ? (
        <Animated.View
          pointerEvents="box-none"
          accessibilityLiveRegion={item.tone === "danger" ? "assertive" : "polite"}
          style={{
            position: "absolute",
            left: space[4],
            right: space[4],
            bottom: bottomOffset,
            opacity: progress,
            transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [reduce ? 0 : 12, 0] }) }],
          }}
        >
          <View
            accessibilityRole={item.tone === "danger" ? "alert" : "text"}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: space[3],
              backgroundColor: ui.surfaceRaised,
              borderColor: ui.borderStrong,
              borderWidth: 1,
              borderRadius: radius.lg,
              paddingLeft: space[4],
              paddingRight: item.action || item.tone === "danger" ? space[1] : space[4],
              paddingVertical: item.action || item.tone === "danger" ? space[1] : space[3],
              shadowColor: elevation.mid.shadowColor,
              shadowOpacity: elevation.mid.shadowOpacity,
              shadowRadius: elevation.mid.shadowRadius,
              elevation: elevation.mid.elevation,
            }}
          >
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: dot[item.tone] }} />
            <Text style={[typeStyle(uiType.body), { color: ui.text, flex: 1 }]}>{item.message}</Text>
            {item.action ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={item.action.label}
                onPress={() => {
                  item.action?.onAction();
                  leave(item.id);
                }}
                style={{ minHeight: touchTarget, paddingHorizontal: space[3], justifyContent: "center" }}
              >
                <Text style={[typeStyle(uiType.label), { color: brand.gold }]}>{item.action.label}</Text>
              </Pressable>
            ) : null}
            {item.action || item.tone === "danger" ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Dismiss"
                onPress={() => leave(item.id)}
                style={{ minWidth: touchTarget, minHeight: touchTarget, alignItems: "center", justifyContent: "center" }}
              >
                <Text style={{ color: ui.textSecondary, fontSize: 18 }}>×</Text>
              </Pressable>
            ) : null}
          </View>
        </Animated.View>
      ) : null}
    </ToastContext.Provider>
  );
}
