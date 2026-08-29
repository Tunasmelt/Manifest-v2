"use client";

import type { Database } from "@manifest/db/types";

type TypographyPreset = NonNullable<
  Database["public"]["Tables"]["documents"]["Row"]["typography_preset"]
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
  onChange: (preset: TypographyPreset) => void;
};

export function TypographyToggle({ value, onChange }: Props) {
  return (
    <div
      className="flex items-center rounded-lg p-0.5 gap-0.5 shrink-0"
      style={{ background: "rgba(255,255,255,0.05)" }}
    >
      {PRESETS.map((p) => (
        <button
          key={p.id}
          onClick={() => onChange(p.id)}
          title={p.hint}
          className="px-2.5 py-1 rounded-md text-xs font-medium transition-colors"
          style={{
            fontFamily:  "var(--font-sans)",
            background:  value === p.id ? "#26211C" : "transparent",
            color:       value === p.id ? "#F2EDE3" : "#8A8275",
            border:      value === p.id ? "1px solid #332C25" : "1px solid transparent",
            cursor:      "pointer",
          }}
        >
          {p.label}
        </button>
      ))}
    </div>
  );
}
