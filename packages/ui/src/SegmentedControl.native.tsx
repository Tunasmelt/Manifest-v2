import { Pressable, Text, View } from "react-native";
import { radius, space, uiType } from "@manifest/config/tokens";
import { typeStyle, ui } from "./theme";

export type SegmentOption<T extends string> = { value: T; label: string };

export type SegmentedControlProps<T extends string> = {
  options: ReadonlyArray<SegmentOption<T>>;
  value: T;
  onChange: (value: T) => void;
  accessibilityLabel?: string;
  disabled?: boolean;
};

/** Tabs within a screen: one choice of a few, shown side by side. */
export function SegmentedControl<T extends string>({ options, value, onChange, accessibilityLabel, disabled }: SegmentedControlProps<T>) {
  return (
    <View
      accessibilityRole="tablist"
      {...(accessibilityLabel ? { accessibilityLabel } : {})}
      style={{
        flexDirection: "row",
        backgroundColor: ui.surface,
        borderRadius: radius.md,
        borderWidth: 1,
        borderColor: ui.border,
        padding: 3,
        gap: 3,
        opacity: disabled ? 0.5 : 1,
      }}
    >
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            disabled={disabled}
            accessibilityRole="tab"
            accessibilityState={{ selected, disabled: Boolean(disabled) }}
            hitSlop={4}
            style={{
              flex: 1,
              minHeight: 38,
              alignItems: "center",
              justifyContent: "center",
              paddingHorizontal: space[2],
              borderRadius: radius.sm + 2,
              backgroundColor: selected ? ui.surfaceRaised : "transparent",
              borderWidth: 1,
              borderColor: selected ? ui.borderStrong : "transparent",
            }}
          >
            <Text numberOfLines={1} style={[typeStyle(uiType.label), { color: selected ? ui.text : ui.textMuted }]}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
