"use client";

import { useState, useTransition } from "react";
import { saveInterests } from "@/lib/actions/profile";

type Interest = {
  id:       string;
  label:    string;
  subtitle: string;
  icon:     string;
};

// Next.js redirect() throws a special internal error — let it propagate
function isRedirectError(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "digest" in err &&
    typeof (err as { digest: unknown }).digest === "string" &&
    (err as { digest: string }).digest.startsWith("NEXT_REDIRECT")
  );
}

const INTERESTS: Interest[] = [
  { id: "essays",    label: "Personal essays",      subtitle: "Memoir, reflection, opinion",  icon: "✦" },
  { id: "fiction",   label: "Short fiction",        subtitle: "Stories under 5,000 words",    icon: "◎" },
  { id: "poetry",    label: "Poetry",               subtitle: "Verse, lyric, experimental",   icon: "∿" },
  { id: "novel",     label: "A novel",              subtitle: "Long-form narrative work",      icon: "⬡" },
  { id: "letters",   label: "Letters & journals",   subtitle: "Personal, private, addressed", icon: "✉" },
  { id: "criticism", label: "Criticism",            subtitle: "Reviews, essays, commentary",  icon: "◈" },
  { id: "travel",    label: "Travel writing",       subtitle: "Places, movement, encounter",  icon: "◷" },
  { id: "notes",     label: "Just notes for now",  subtitle: "No pressure, any direction",   icon: "·" },
];

type Props = { next?: string };

export function InterestsPicker({ next }: Props) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [isPending, startTransition] = useTransition();
  const [submitError, setSubmitError] = useState<string | null>(null);

  function toggle(id: string) {
    setSelected((prev) => {
      const updated = new Set(prev); // B1: renamed from `next` to avoid shadowing prop
      if (updated.has(id)) updated.delete(id);
      else updated.add(id);
      return updated;
    });
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitError(null);
    const fd = new FormData();
    fd.append("interests", JSON.stringify([...selected]));
    if (next) fd.append("next", next);

    startTransition(async () => {
      try {
        await saveInterests(fd);
      } catch (err) {
        // E1: let redirect() propagate — it throws NEXT_REDIRECT internally
        if (isRedirectError(err)) throw err;
        // All other errors: show feedback so user isn't silently stuck
        setSubmitError("Something went wrong. Please try again.");
      }
    });
  }

  return (
    <form onSubmit={handleSubmit}>
      {/* E3: accessible group wrapper so screen readers know what these buttons are for */}
      <div
        role="group"
        aria-label="Writing interests"
        style={{
          display:               "grid",
          gridTemplateColumns:   "1fr 1fr",
          gap:                   10,
          marginBottom:          24,
        }}
      >
        {INTERESTS.map((item) => {
          const active = selected.has(item.id);
          return (
            <button
              key={item.id}
              type="button"
              aria-pressed={active}   /* B5: screen-reader selection state */
              disabled={isPending}    /* B2: no toggles after submit starts */
              onClick={() => toggle(item.id)}
              style={{
                textAlign:     "left",
                padding:       "14px 16px",
                borderRadius:  12,
                border:        active
                  ? "1.5px solid #D4A24C"
                  : "1px solid #26211C",
                background:    active
                  ? "rgba(212,162,76,0.08)"
                  : "#1C1815",
                cursor:        isPending ? "default" : "pointer",
                transition:    "border-color 0.15s, background 0.15s, opacity 0.15s",
                position:      "relative",
                overflow:      "hidden",
                opacity:       isPending ? 0.5 : 1,
              }}
            >
              {/* Gold tick when selected */}
              {active && (
                <div
                  style={{
                    position:        "absolute",
                    top:             8,
                    right:           8,
                    width:           16,
                    height:          16,
                    borderRadius:    99,
                    background:      "#D4A24C",
                    display:         "flex",
                    alignItems:      "center",
                    justifyContent:  "center",
                  }}
                >
                  <svg width="9" height="9" viewBox="0 0 9 9" fill="none">
                    <path d="M1.5 4.5L3.5 6.5L7.5 2.5" stroke="#14110F" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"/>
                  </svg>
                </div>
              )}

              {/* Icon */}
              <span
                style={{
                  fontFamily:  "var(--font-display)",
                  fontSize:    18,
                  color:       active ? "#D4A24C" : "#3D352C",
                  display:     "block",
                  marginBottom: 8,
                  transition:  "color 0.15s",
                }}
              >
                {item.icon}
              </span>

              {/* Label */}
              <span
                style={{
                  fontFamily:    "var(--font-serif)",
                  fontSize:      13,
                  fontWeight:    500,
                  color:         active ? "#F2EDE3" : "#8A8275",
                  display:       "block",
                  lineHeight:    1.3,
                  marginBottom:  3,
                  transition:    "color 0.15s",
                }}
              >
                {item.label}
              </span>

              {/* Subtitle */}
              <span
                style={{
                  fontFamily:    "var(--font-mono)",
                  fontSize:      9.5,
                  letterSpacing: "0.04em",
                  color:         active ? "rgba(212,162,76,0.7)" : "#3D352C",
                  display:       "block",
                  lineHeight:    1.4,
                  transition:    "color 0.15s",
                }}
              >
                {item.subtitle}
              </span>
            </button>
          );
        })}
      </div>

      {/* Selection count hint */}
      <p
        style={{
          fontFamily:    "var(--font-mono)",
          fontSize:      10,
          letterSpacing: "0.08em",
          color:         "#5C5648",
          marginBottom:  16,
          textAlign:     "center",
          minHeight:     14,
        }}
      >
        {selected.size === 0
          ? "SELECT ANY THAT APPLY — OR SKIP"
          : `${selected.size} SELECTED`}
      </p>

      {/* E1: surface any non-redirect errors */}
      {submitError && (
        <p
          style={{
            fontFamily:    "var(--font-sans)",
            fontSize:      12,
            color:         "#C75A3A",
            background:    "rgba(199,90,58,0.08)",
            border:        "1px solid rgba(199,90,58,0.2)",
            borderRadius:  8,
            padding:       "8px 12px",
            marginBottom:  12,
            lineHeight:    1.4,
          }}
          role="alert"
        >
          {submitError}
        </p>
      )}

      <button
        type="submit"
        disabled={isPending}
        style={{
          width:         "100%",
          padding:       "11px 0",
          borderRadius:  10,
          border:        "none",
          background:    "#D4A24C",
          color:         "#14110F",
          fontFamily:    "var(--font-sans)",
          fontSize:      14,
          fontWeight:    600,
          cursor:        isPending ? "default" : "pointer",
          opacity:       isPending ? 0.6 : 1,
          transition:    "opacity 0.15s",
        }}
      >
        {isPending ? "Saving…" : selected.size === 0 ? "Skip for now" : "Continue"}
      </button>
    </form>
  );
}
