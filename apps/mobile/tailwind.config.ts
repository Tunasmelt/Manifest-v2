import type { Config } from "tailwindcss";
import { manifestTailwindPreset } from "@manifest/config/tailwind";

const nativewind = require("nativewind/preset");

export default {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  presets: [nativewind, manifestTailwindPreset],
} satisfies Config;
