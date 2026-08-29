"use client";

import { useEffect } from "react";
import Link from "next/link";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Log to your error monitoring service here (e.g. Sentry)
    console.error(error);
  }, [error]);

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
          color:         "#C75A3A",
          marginBottom:  24,
        }}
      >
        Something went wrong
      </span>

      <h1
        style={{
          fontFamily:    "var(--font-display)",
          fontSize:      "clamp(28px, 4vw, 48px)",
          fontWeight:    500,
          fontStyle:     "italic",
          letterSpacing: "-0.02em",
          color:         "#F2EDE3",
          margin:        "0 0 16px",
        }}
      >
        Unexpected error.
      </h1>

      <p
        style={{
          fontFamily: "var(--font-serif)",
          fontSize:   16,
          color:      "#5C5648",
          lineHeight: 1.6,
          maxWidth:   380,
          margin:     "0 0 40px",
        }}
      >
        An unexpected error occurred. Your work is saved — try reloading.
        {error.digest && (
          <span
            style={{
              display:       "block",
              marginTop:     8,
              fontFamily:    "var(--font-mono)",
              fontSize:      10,
              color:         "#3A342C",
              letterSpacing: "0.06em",
            }}
          >
            Error ID: {error.digest}
          </span>
        )}
      </p>

      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", justifyContent: "center" }}>
        <button
          onClick={reset}
          style={{
            padding:       "12px 28px",
            background:    "#D4A24C",
            color:         "#14110F",
            borderRadius:  99,
            fontFamily:    "var(--font-sans)",
            fontSize:      13,
            fontWeight:    500,
            border:        "none",
            cursor:        "pointer",
          }}
        >
          Try again
        </button>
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
