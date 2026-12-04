"use client";


type TypographyPreset = NonNullable<
  ManifestTypographyPreset
>;

type Preset = {
  id:    TypographyPreset;
  label: string;
  hint:  string;
};

// Labels match the design typography picker (font name, not generic label)
const PRESETS: Preset[] = [
  { id: "novel",    label: "Novel",    hint: "Source Serif 4 · 16pt · 1.8" },
  { id: "journal",  label: "Journal",  hint: "Fraunces italic · 15pt · 1.75" },
  { id: "magazine", label: "Magazine", hint: "Geist sans · 16pt · 1.55" },
];

type Props = {
  value:    TypographyPreset;
  disabled?: boolean;
  onChange: (preset: TypographyPreset) => void;
};

export function TypographyToggle({ value, disabled = false, onChange }: Props) {
  return (
    <div
      className="flex items-center rounded-lg p-0.5 gap-0.5 shrink-0"
      style={{ background: "rgba(255,255,255,0.05)" }}
    >
      {PRESETS.map((p) => (
        <button
          key={p.id}
          type="button"
          aria-pressed={value === p.id}
          disabled={disabled}
          onClick={() => onChange(p.id)}
          title={p.hint}
          className="px-2.5 py-1 rounded-md text-xs font-medium transition-colors disabled:opacity-60"
          style={{
            fontFamily:  "var(--font-sans)",
            background:  value === p.id ? "#26211C" : "transparent",
            color:       value === p.id ? "#F2EDE3" : "#8A8275",
            border:      value === p.id ? "1px solid #332C25" : "1px solid transparent",
            cursor:      disabled ? "default" : "pointer",
          }}
        >
          {p.label}
        </button>
      ))}
    </div>
  );
}import type { TypographyPreset as ManifestTypographyPreset } from "@manifest/types";
