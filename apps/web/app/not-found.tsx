import Link from "next/link";

export default function NotFound() {
  return (
    <main
      style={{
        minHeight:      "100vh",
        background:     "#14110F",
        display:        "flex",
        flexDirection:  "column",
        alignItems:     "center",
        justifyContent: "center",
        padding:        "40px 24px",
        textAlign:      "center",
      }}
    >
      <span
        style={{
          fontFamily:    "var(--font-mono)",
          fontSize:       10,
          letterSpacing: "0.22em",
          textTransform: "uppercase",
          color:         "#D4A24C",
          marginBottom:  24,
        }}
      >
        404
      </span>

      <h1
        style={{
          fontFamily:    "var(--font-display)",
          fontSize:      "clamp(36px, 6vw, 64px)",
          fontWeight:    500,
          fontStyle:     "italic",
          letterSpacing: "-0.02em",
          color:         "#F2EDE3",
          margin:        "0 0 16px",
        }}
      >
        Page not found.
      </h1>

      <p
        style={{
          fontFamily: "var(--font-serif)",
          fontSize:   17,
          color:      "#5C5648",
          lineHeight: 1.6,
          maxWidth:   380,
          margin:     "0 0 40px",
        }}
      >
        This page doesn&apos;t exist, or you don&apos;t have permission to see it.
      </p>

      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", justifyContent: "center" }}>
        <Link
          href="/explore"
          style={{
            padding:        "12px 28px",
            background:     "#D4A24C",
            color:          "#14110F",
            borderRadius:   99,
            fontFamily:     "var(--font-sans)",
            fontSize:       13,
            fontWeight:     500,
            textDecoration: "none",
          }}
        >
          Explore Manifest
        </Link>
        <Link
          href="/"
          style={{
            padding:        "12px 28px",
            background:     "transparent",
            color:          "#8A8275",
            border:         "1px solid #332C25",
            borderRadius:   99,
            fontFamily:     "var(--font-sans)",
            fontSize:       13,
            textDecoration: "none",
          }}
        >
          Go home
        </Link>
      </div>
    </main>
  );
}
