import { colors } from "./theme";
import { brand, contentStateColors, fonts, palette, paperTones, radius } from "./tokens";

const ui = palette.dark;

/**
 * Tailwind preset built from the FEAT-026 tokens. Semantic names first
 * (`bg-canvas`, `text-content-muted`), legacy theme names kept so older
 * classes still resolve.
 */
export const manifestTailwindPreset = {
  theme: {
    extend: {
      colors: {
        ...colors,
        canvas: ui.bg,
        surface: ui.surface,
        raised: ui.surfaceRaised,
        line: ui.border,
        "line-strong": ui.borderStrong,
        content: ui.text,
        "content-2": ui.textSecondary,
        "content-muted": ui.textMuted,
        gold: brand.gold,
        "gold-pressed": brand.goldPressed,
        "gold-text": ui.accentText,
        "on-gold": ui.onAccent,
        danger: ui.danger,
        "danger-fill": ui.dangerFill,
        "on-danger": ui.onDanger,
        positive: ui.success,
        oxblood: brand.oxblood,
        page: brand.pageSurface,
        ...Object.fromEntries(
          Object.entries(contentStateColors).flatMap(([k, v]) => [
            [`state-${k}`, v.text],
            [`state-${k}-bg`, v.bg],
          ]),
        ),
        ...Object.fromEntries(
          Object.entries(paperTones).flatMap(([k, v]) => [
            [`tone-${k}`, v.bg],
            [`tone-${k}-text`, v.text],
            [`tone-${k}-muted`, v.textMuted],
          ]),
        ),
      },
      fontFamily: {
        display: [fonts.display],
        "display-italic": [fonts.displayItalic],
        serif: [fonts.serif],
        "serif-italic": [fonts.serifItalic],
        "serif-bold": [fonts.serifBold],
        sans: [fonts.sans],
        "sans-medium": [fonts.sansMedium],
        "sans-semibold": [fonts.sansSemiBold],
        mono: [fonts.mono],
      },
      borderRadius: {
        sm: `${radius.sm}px`,
        DEFAULT: `${radius.md}px`,
        md: `${radius.md}px`,
        lg: `${radius.lg}px`,
        xl: `${radius.xl}px`,
        pill: `${radius.pill}px`,
      },
      minHeight: { touch: "44px" },
      minWidth: { touch: "44px" },
      lineHeight: {
        reader: "1.75",
        ui: "1.55",
      },
    },
  },
};
