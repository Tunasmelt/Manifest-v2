import { Easing, type TextStyle } from "react-native";
import { motion, palette, type TypeStyle, uiType } from "@manifest/config/tokens";

/** The mobile app ships the dark palette (DESIGN.md: dark editorial). */
export const ui = palette.dark;

export type UiTypeName = keyof typeof uiType;

export function typeStyle(t: TypeStyle): TextStyle {
  return { fontFamily: t.fontFamily, fontSize: t.fontSize, lineHeight: t.lineHeight, letterSpacing: t.letterSpacing };
}

export const easing = {
  standard: Easing.bezier(...motion.easing.standard),
  enter: Easing.bezier(...motion.easing.enter),
  exit: Easing.bezier(...motion.easing.exit),
};
