import Link from "next/link";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-ink flex">
      {/* Left panel — branding (dark ink, always dark) */}
      <div className="hidden lg:flex lg:w-1/2 bg-ink2 flex-col justify-between p-12 border-r border-ink4">
        <Link
          href="/"
          style={{
            fontFamily:   "var(--font-display)",
            fontStyle:    "italic",
            fontSize:     22,
            fontWeight:   300,
            color:        "#F2EDE3",
            textDecoration: "none",
            letterSpacing: "-0.01em",
          }}
        >
          Manifest<span style={{ color: "#D4A24C", marginLeft: 2 }}>·</span>
        </Link>
        <blockquote
          style={{
            fontFamily:  "var(--font-serif)",
            fontStyle:   "italic",
            fontSize:    17,
            lineHeight:  1.65,
            color:       "#8A8275",
            maxWidth:    300,
          }}
        >
          &ldquo;The world begins on a blank page.&rdquo;
        </blockquote>
      </div>

      {/* Right panel — form (dark) */}
      <div className="flex-1 flex flex-col items-center justify-center px-6 py-12 bg-ink">
        <div className="w-full max-w-sm">
          {/* Mobile wordmark */}
          <Link
            href="/"
            className="block mb-10 lg:hidden"
            style={{
              fontFamily:   "var(--font-display)",
              fontStyle:    "italic",
              fontSize:     22,
              fontWeight:   300,
              color:        "#F2EDE3",
              textDecoration: "none",
              letterSpacing: "-0.01em",
            }}
          >
            Manifest<span style={{ color: "#D4A24C", marginLeft: 2 }}>·</span>
          </Link>
          {children}
        </div>
      </div>
    </div>
  );
}
