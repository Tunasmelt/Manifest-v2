import { Text as RNText, type TextProps as RNTextProps } from "react-native";
import { uiType } from "@manifest/config/tokens";
import { typeStyle, ui, type UiTypeName } from "./theme";

export type TextTone = "default" | "secondary" | "muted" | "accent" | "danger" | "success" | "onAccent";

const toneColor: Record<TextTone, string> = {
  default: ui.text,
  secondary: ui.textSecondary,
  muted: ui.textMuted,
  accent: ui.accentText,
  danger: ui.danger,
  success: ui.success,
  onAccent: ui.onAccent,
};

export type TextProps = RNTextProps & { variant?: UiTypeName; tone?: TextTone };

/** Token-styled text. `kicker` renders in uppercase mono, as DESIGN.md labels do. */
export function Text({ variant = "body", tone = "default", style, children, ...rest }: TextProps) {
  return (
    <RNText
      {...rest}
      style={[
        typeStyle(uiType[variant]),
        { color: toneColor[tone] },
        variant === "kicker" ? { textTransform: "uppercase" } : null,
        style,
      ]}
    >
      {children}
    </RNText>
  );
}
