import type { Config } from "tailwindcss";
import { colors } from "@manifest/config/theme";

const nativewind = require("nativewind/preset");

export default {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  presets: [nativewind],
  theme: {
    extend: {
      colors: {
        ...colors,
        "accent-dark": colors.accentDark,
        "paper-warm": colors.cream,
        "paper-sepia": colors.sepia,
      },
    },
  },
} satisfies Config;
