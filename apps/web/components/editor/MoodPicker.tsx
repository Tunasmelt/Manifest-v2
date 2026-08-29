"use client";

export type MoodTag =
  | "melancholy" | "hopeful" | "funny" | "sharp"
  | "quiet"      | "strange" | "tender";

const MOODS: { id: MoodTag; emoji: string; label: string }[] = [
  { id: "melancholy", emoji: "🌧", label: "Melancholy" },
  { id: "hopeful",    emoji: "🌱", label: "Hopeful"    },
  { id: "funny",      emoji: "😄", label: "Funny"      },
  { id: "sharp",      emoji: "⚡", label: "Sharp"      },
  { id: "quiet",      emoji: "🌿", label: "Quiet"      },
  { id: "strange",    emoji: "🌀", label: "Strange"    },
  { id: "tender",     emoji: "🕯", label: "Tender"     },
];

type Props = {
  /** Currently selected mood, or null if unset */
  selected:  MoodTag | null;
  onChange:  (mood: MoodTag | null) => void;
  onPublish: () => void;
  onSkip:    () => void;
  isPending: boolean;
};

/**
 * Inline interstitial shown inside ContentStateToggle before publishing.
 * Lets the writer tag the tone of their piece — or skip entirely.
 */
export function MoodPicker({ selected, onChange, onPublish, onSkip, isPending }: Props) {
  return (
    <div style={{ padding: "14px 16px" }}>
      {/* Heading */}
      <p
        style={{
          fontFamily:    "var(--font-mono)",
          fontSize:      9.5,
          fontWeight:    600,
          color:         "#5C5648",
          letterSpacing: "0.1em",
          textTransform: "uppercase",
          marginBottom:  10,
        }}
      >
        What&apos;s the mood?
      </p>

      {/* 2-column mood grid */}
      <div
        style={{
          display:             "grid",
          gridTemplateColumns: "1fr 1fr",
          gap:                 5,
          marginBottom:        14,
        }}
      >
        {MOODS.map((m) => {
          const active = selected === m.id;
          return (
            <button
              key={m.id}
              onClick={() => onChange(active ? null : m.id)}
              style={{
                display:      "flex",
                alignItems:   "center",
                gap:          6,
                padding:      "6px 10px",
                borderRadius: 8,
                border:       `1px solid ${active ? "rgba(212,162,76,0.55)" : "#332C25"}`,
                background:   active ? "rgba(212,162,76,0.12)" : "transparent",
                color:        active ? "#D4A24C" : "#8A8275",
                fontFamily:   "var(--font-sans)",
                fontSize:     12,
                cursor:       "pointer",
                textAlign:    "left",
                transition:   "all 0.1s",
              }}
              onMouseEnter={(e) => {
                if (!active) (e.currentTarget as HTMLElement).style.borderColor = "#5C5648";
              }}
              onMouseLeave={(e) => {
                if (!active) (e.currentTarget as HTMLElement).style.borderColor = "#332C25";
              }}
            >
              <span>{m.emoji}</span>
              <span>{m.label}</span>
            </button>
          );
        })}
      </div>

      {/* Action row */}
      <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
        <button
          onClick={onPublish}
          disabled={isPending}
          style={{
            flex:         1,
            padding:      "8px 0",
            borderRadius: 8,
            background:   isPending ? "#8A6B2A" : "#D4A24C",
            border:       "none",
            color:        "#14110F",
            fontFamily:   "var(--font-mono)",
            fontSize:     11,
            fontWeight:   700,
            letterSpacing: "0.06em",
            cursor:       isPending ? "wait" : "pointer",
            transition:   "background 0.1s",
          }}
        >
          {isPending ? "Publishing…" : "Publish"}
        </button>

        <button
          onClick={onSkip}
          disabled={isPending}
          style={{
            padding:      "8px 12px",
            borderRadius: 8,
            background:   "transparent",
            border:       "1px solid #332C25",
            color:        "#5C5648",
            fontFamily:   "var(--font-sans)",
            fontSize:     12,
            cursor:       isPending ? "not-allowed" : "pointer",
            whiteSpace:   "nowrap",
          }}
        >
          Skip
        </button>
      </div>
    </div>
  );
}
