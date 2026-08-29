export default function AppLoading() {
  return (
    <div
      style={{
        minHeight:      "60vh",
        display:        "flex",
        alignItems:     "center",
        justifyContent: "center",
      }}
    >
      <span
        style={{
          fontFamily:    "var(--font-mono)",
          fontSize:       10,
          letterSpacing: "0.2em",
          textTransform: "uppercase",
          color:         "#3A342C",
          animation:     "pulse 1.5s ease-in-out infinite",
        }}
      >
        Loading…
      </span>
    </div>
  );
}
