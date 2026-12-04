import { forwardRef, useState } from "react";
import { Text, TextInput, View, type TextInputProps } from "react-native";
import { radius, space, uiType } from "@manifest/config/tokens";
import { typeStyle, ui } from "./theme";

export type TextFieldProps = Omit<TextInputProps, "style"> & {
  label?: string;
  helper?: string;
  error?: string | null;
  /** Taller multi-line field. */
  multiline?: boolean;
};

export const TextField = forwardRef<TextInput, TextFieldProps>(function TextField(
  { label, helper, error, multiline, editable = true, onFocus, onBlur, ...rest },
  ref,
) {
  const [focused, setFocused] = useState(false);
  const borderColor = error ? ui.danger : focused ? ui.focus : ui.border;
  return (
    <View style={{ gap: space[2] }}>
      {label ? (
        <Text style={[typeStyle(uiType.kicker), { color: ui.textMuted, textTransform: "uppercase" }]}>{label}</Text>
      ) : null}
      <TextInput
        ref={ref}
        {...rest}
        editable={editable}
        multiline={multiline ?? false}
        accessibilityLabel={rest.accessibilityLabel ?? label}
        placeholderTextColor={ui.textMuted}
        selectionColor={ui.accent}
        cursorColor={ui.accent}
        onFocus={(e) => {
          setFocused(true);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          onBlur?.(e);
        }}
        style={[
          typeStyle(uiType.body),
          {
            color: ui.text,
            backgroundColor: ui.surface,
            borderWidth: 1,
            borderColor,
            borderRadius: radius.md,
            paddingHorizontal: space[4],
            paddingVertical: space[3],
            minHeight: multiline ? 112 : 48,
            textAlignVertical: multiline ? "top" : "center",
            opacity: editable ? 1 : 0.5,
          },
        ]}
      />
      {error ? (
        <Text accessibilityLiveRegion="polite" style={[typeStyle(uiType.caption), { color: ui.danger }]}>
          {error}
        </Text>
      ) : helper ? (
        <Text style={[typeStyle(uiType.caption), { color: ui.textMuted }]}>{helper}</Text>
      ) : null}
    </View>
  );
});
