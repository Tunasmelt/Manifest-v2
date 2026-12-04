import { Pressable, Text } from "react-native";

/** Filter pill: gold outline and tint when selected. */
export function Chip({ label, selected, onPress, capitalize }: { label: string; selected: boolean; onPress: () => void; capitalize?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      hitSlop={{ top: 6, bottom: 6 }}
      className={`h-9 flex-row items-center rounded-pill border px-4 ${selected ? "border-gold bg-state-scheduled-bg" : "border-line bg-surface"}`}
    >
      <Text className={`font-sans-medium text-[13px] ${capitalize ? "capitalize" : ""} ${selected ? "text-gold" : "text-content-2"}`}>{label}</Text>
    </Pressable>
  );
}

/** Screen title block shared by the tab screens. */
export function ScreenTitle({ kicker, title, children }: { kicker?: string; title: string; children?: React.ReactNode }) {
  return (
    <>
      {kicker ? <Text className="font-mono text-[11px] uppercase tracking-[1.5px] text-content-muted">{kicker}</Text> : null}
      <Text className="mt-1 font-display text-[32px] leading-[38px] text-content" accessibilityRole="header">
        {title}
      </Text>
      {children}
    </>
  );
}
