import type { Config } from "tailwindcss";
import { colors, fontFamilies } from "./theme";

export const manifestTailwindPreset = {
  theme: {
    extend: {
      colors: {
        ink: colors.ink,
        paper: colors.paper,
        accent: colors.accent,
        "accent-dark": colors.accentDark,
        muted: colors.muted,
        border: colors.border,
        error: colors.error,
        success: colors.success,
        "paper-warm": colors.paperWarm,
        "paper-sepia": colors.paperSepia,
        "paper-cool": colors.paperCool,
        "paper-dark": colors.paperDark,
        "paper-true-dark": colors.paperTrueDark,
      },
      fontFamily: {
        sans: [fontFamilies.sans],
        lora: [fontFamilies.lora],
        merriweather: [fontFamilies.merriweather],
        georgia: [fontFamilies.georgia],
        "ia-writer": [fontFamilies.iaWriter],
      },
      lineHeight: {
        relaxed: "1.8",
        comfortable: "1.75",
        tight: "1.55",
      },
    },
  },
} satisfies Partial<Config>;
