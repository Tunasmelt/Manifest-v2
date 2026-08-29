import type { Database } from "@manifest/db/types";

type Format = Database["public"]["Tables"]["documents"]["Row"]["format"];

const CONFIG: Record<Format, { label: string; icon: React.ReactNode }> = {
  portrait:  { label: "Portrait",  icon: <PortraitIcon /> },
  landscape: { label: "Landscape", icon: <LandscapeIcon /> },
  square:    { label: "Square",    icon: <SquareIcon /> },
};

export function FormatBadge({ format }: { format: Format }) {
  const { label, icon } = CONFIG[format];
  return (
    <span
      className="shrink-0 flex items-center gap-1.5 px-2.5 py-1 rounded-full select-none"
      style={{
        background:    "rgba(255,255,255,0.05)",
        border:        "0.5px solid #332C25",
        color:         "#8A8275",
        fontFamily:    "var(--font-mono)",
        fontSize:      10,
        letterSpacing: "0.1em",
        textTransform: "uppercase",
      }}
    >
      {icon}
      {label}
    </span>
  );
}

function PortraitIcon() {
  return (
    <svg width="10" height="12" viewBox="0 0 10 12" fill="none">
      <rect x="1" y="1" width="8" height="10" rx="1" stroke="currentColor" strokeWidth="1.2" />
    </svg>
  );
}

function LandscapeIcon() {
  return (
    <svg width="12" height="10" viewBox="0 0 12 10" fill="none">
      <rect x="1" y="1" width="10" height="8" rx="1" stroke="currentColor" strokeWidth="1.2" />
    </svg>
  );
}

function SquareIcon() {
  return (
    <svg width="11" height="11" viewBox="0 0 11 11" fill="none">
      <rect x="1" y="1" width="9" height="9" rx="1" stroke="currentColor" strokeWidth="1.2" />
    </svg>
  );
}
