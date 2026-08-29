/**
 * 3-step onboarding progress indicator.
 * Steps: 1 = Username · 2 = Interests · 3 = Done
 */
export function OnboardingProgress({ step }: { step: 1 | 2 | 3 }) {
  const steps = [
    { n: 1, label: "Username"  },
    { n: 2, label: "Interests" },
    { n: 3, label: "Done"      },
  ] as const;

  return (
    <div style={{ display: "flex", alignItems: "center", gap: 0, marginBottom: 32 }}>
      {steps.map((s, i) => {
        const done   = s.n < step;
        const active = s.n === step;

        return (
          <div key={s.n} style={{ display: "flex", alignItems: "center", flex: i < steps.length - 1 ? 1 : undefined }}>
            {/* Circle */}
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4 }}>
              <div
                style={{
                  width:        20,
                  height:       20,
                  borderRadius: 99,
                  display:      "flex",
                  alignItems:   "center",
                  justifyContent: "center",
                  background:   done    ? "#D4A24C"
                              : active  ? "rgba(212,162,76,0.15)"
                              : "rgba(51,44,37,0.5)",
                  border:       active  ? "1.5px solid #D4A24C"
                              : done    ? "none"
                              : "1px solid #3D352C",
                  transition:   "background 0.2s, border 0.2s",
                }}
              >
                {done ? (
                  <CheckIcon />
                ) : (
                  <span
                    style={{
                      fontFamily:    "var(--font-mono)",
                      fontSize:      9,
                      fontWeight:    600,
                      color:         active ? "#D4A24C" : "#5C5648",
                      letterSpacing: "0.05em",
                      lineHeight:    1,
                    }}
                  >
                    {s.n}
                  </span>
                )}
              </div>
              <span
                style={{
                  fontFamily:    "var(--font-mono)",
                  fontSize:      9,
                  letterSpacing: "0.1em",
                  textTransform: "uppercase",
                  color:         active ? "#D4A24C" : done ? "#8A8275" : "#3D352C",
                  whiteSpace:    "nowrap",
                }}
              >
                {s.label}
              </span>
            </div>

            {/* Connector bar — B3: use alignSelf+marginTop to sit at circle centre,
                not at the mid-point of the full step item (circle + label). */}
            {i < steps.length - 1 && (
              <div
                style={{
                  flex:       1,
                  height:     1,
                  margin:     "0 6px",
                  marginTop:  9,   // circle is 20px tall → centre at 10px; bar height 1px → top at 9.5≈9
                  alignSelf:  "flex-start",
                  background: done ? "#D4A24C" : "#26211C",
                  transition: "background 0.2s",
                }}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

function CheckIcon() {
  return (
    <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
      <path d="M2 5l2.5 2.5L8 3" stroke="#14110F" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
    </svg>
  );
}
