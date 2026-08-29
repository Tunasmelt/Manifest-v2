"use client";

import { useTransition } from "react";
import type { Database } from "@manifest/db/types";

type CanvasFormat = Database["public"]["Tables"]["documents"]["Insert"]["format"];

type FormatOption = {
  id: CanvasFormat;
  label: string;
  description: string;
  aspect: string;
  widthClass: string;
  example: string;
};

const FORMATS: FormatOption[] = [
  {
    id: "portrait",
    label: "Portrait",
    description: "A4-ish — novels, journals, essays",
    aspect: "794 / 1123",
    widthClass: "w-20",
    example: "Chapter One",
  },
  {
    id: "landscape",
    label: "Landscape",
    description: "16:9 — articles, magazines, slides",
    aspect: "16 / 9",
    widthClass: "w-36",
    example: "Feature Story",
  },
  {
    id: "square",
    label: "Square",
    description: "1:1 — notes, poems, cards",
    aspect: "1 / 1",
    widthClass: "w-28",
    example: "A thought.",
  },
];

type Props = {
  createDocument: (format: CanvasFormat) => Promise<{ error: string } | void>;
};

export function FormatPicker({ createDocument }: Props) {
  const [pending, startTransition] = useTransition();

  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
      {FORMATS.map((fmt) => (
        <button
          key={fmt.id}
          disabled={pending}
          onClick={() => startTransition(() => { void createDocument(fmt.id); })}
          className="group flex flex-col items-center gap-5 p-6 rounded-2xl transition-all text-left disabled:opacity-50 disabled:cursor-wait"
          style={{
            background:  "#1C1815",
            border:      "1px solid #332C25",
          }}
          onMouseEnter={(e) => {
            (e.currentTarget as HTMLElement).style.borderColor = "rgba(212,162,76,0.4)";
            (e.currentTarget as HTMLElement).style.background = "#26211C";
          }}
          onMouseLeave={(e) => {
            (e.currentTarget as HTMLElement).style.borderColor = "#332C25";
            (e.currentTarget as HTMLElement).style.background = "#1C1815";
          }}
        >
          {/* Page preview */}
          <div
            className={[fmt.widthClass, "rounded shadow-sm flex items-center justify-center overflow-hidden"].join(" ")}
            style={{
              aspectRatio: fmt.aspect,
              background:  "#EDE2CD",  /* sepia tone preview */
              border:      "1px solid rgba(61,46,31,0.3)",
            }}
          >
            <span
              style={{
                fontSize:   9,
                color:      "#8A6D52",
                fontFamily: "var(--font-serif)",
                fontStyle:  "italic",
                padding:    "0 8px",
                textAlign:  "center",
                lineHeight: 1.5,
              }}
            >
              {fmt.example}
            </span>
          </div>

          {/* Labels */}
          <div className="text-center">
            <p
              className="text-sm font-medium transition-colors"
              style={{ color: "#C4BBA9" }}
            >
              {fmt.label}
            </p>
            <p className="mt-0.5 text-xs text-paper-muted leading-snug">{fmt.description}</p>
          </div>
        </button>
      ))}
    </div>
  );
}
