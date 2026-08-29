// Landing page — dark editorial aesthetic matching Claude design (Milestone 6)
// Hero, marquee strip, manifesto, pricing — full design implemented here.

import Link from "next/link";

export default function LandingPage() {
  return (
    <main style={{ background: "#14110F", color: "#F2EDE3", minHeight: "100vh", overflowX: "hidden" }}>

      {/* ══ Nav ══════════════════════════════════════════════════════════════ */}
      <nav style={{ display: "flex", alignItems: "center", justifyContent: "space-between", borderBottom: "1px solid #1C1815" }} className="px-5 py-5 md:px-[60px]">
        {/* Wordmark */}
        <Link
          href="/"
          style={{ fontFamily: "var(--font-display)", fontSize: 20, fontWeight: 500, color: "#F2EDE3", textDecoration: "none", letterSpacing: "-0.01em" }}
        >
          <em>M</em>anifest<span style={{ color: "#D4A24C", fontFamily: "var(--font-serif)", marginLeft: 1 }}>·</span>
        </Link>
        <div style={{ display: "flex", alignItems: "center", gap: 32 }}>
          <a href="/explore" style={navLink}>Explore</a>
          <a href="/login"   style={navLink}>Sign in</a>
          <a
            href="/signup"
            style={{
              padding:      "9px 22px",
              background:   "#D4A24C",
              color:        "#14110F",
              borderRadius: 99,
              fontFamily:   "var(--font-sans)",
              fontSize:     13.5,
              fontWeight:   500,
              textDecoration: "none",
              letterSpacing: "0.01em",
            }}
          >
            Start writing
          </a>
        </div>
      </nav>

      {/* ══ Hero ═════════════════════════════════════════════════════════════ */}
      <section className="px-5 pt-16 pb-12 md:px-[60px] md:pt-[100px] md:pb-[80px]" style={{ maxWidth: 960, margin: "0 auto", textAlign: "center" }}>
        {/* Kicker */}
        <div style={{ fontFamily: "var(--font-mono)", fontSize: 11, letterSpacing: "0.22em", textTransform: "uppercase", color: "#D4A24C", marginBottom: 28 }}>
          Writing · Design · Publishing
        </div>

        {/* Hero heading — 96px Fraunces display */}
        <h1
          style={{
            fontFamily:    "var(--font-display)",
            fontSize:      "clamp(52px, 8vw, 96px)",
            fontWeight:    500,
            lineHeight:    1.0,
            letterSpacing: "-0.03em",
            color:         "#F2EDE3",
            margin:        "0 0 28px",
          }}
        >
          Write what matters.<br />
          <em style={{ color: "#D4A24C" }}>Publish when it does.</em>
        </h1>

        <p style={{ fontFamily: "var(--font-serif)", fontSize: 19, lineHeight: 1.65, color: "#8A8275", maxWidth: 540, margin: "0 auto 48px" }}>
          Manifest is a page-design and publishing platform for essays, stories, journals, and novels — crafted for writers who care about form as much as content.
        </p>

        <div style={{ display: "flex", gap: 12, justifyContent: "center", alignItems: "center" }}>
          <a
            href="/signup"
            style={{ padding: "14px 32px", background: "#D4A24C", color: "#14110F", borderRadius: 99, fontFamily: "var(--font-sans)", fontSize: 14, fontWeight: 500, textDecoration: "none" }}
          >
            Start writing — it&apos;s free
          </a>
          <a
            href="/explore"
            style={{ padding: "14px 32px", background: "transparent", color: "#C4BBA9", border: "1px solid #332C25", borderRadius: 99, fontFamily: "var(--font-sans)", fontSize: 14, textDecoration: "none" }}
          >
            Explore Manifest
          </a>
        </div>
      </section>

      {/* ══ Marquee strip ════════════════════════════════════════════════════ */}
      <div style={{ borderTop: "1px solid #1C1815", borderBottom: "1px solid #1C1815", padding: "14px 0", overflow: "hidden", background: "#0D0B09" }}>
        <div className="marquee-track" style={{ display: "flex", gap: 48, whiteSpace: "nowrap", fontFamily: "var(--font-mono)", fontSize: 11, letterSpacing: "0.18em", textTransform: "uppercase", color: "#5C5648" }}>
          {(["Notes", "Essays", "Novels", "Pages", "Journals", "Letters", "Poetry", "Short Stories", "Travel Writing", "Criticism",
             "Notes", "Essays", "Novels", "Pages", "Journals", "Letters", "Poetry", "Short Stories", "Travel Writing", "Criticism"]).map((t, i) => (
            <span key={i}>{t} <span style={{ color: "#D4A24C", margin: "0 24px" }}>·</span></span>
          ))}
        </div>
      </div>

      {/* ══ Feature blocks ═══════════════════════════════════════════════════ */}
      <section className="px-5 py-16 md:px-[60px] md:py-[100px]" style={{ maxWidth: 1100, margin: "0 auto" }}>
        <div className="marketing-features-grid">

          {/* Canvas editor feature */}
          <FeatureBlock
            kicker="Design"
            title="Your page, your canvas"
            body="Drag text, place images, pick your typeface. Portrait, landscape, or square — designed like a spread, not a form."
            preview={<CanvasPreview />}
          />

          {/* Pipeline feature */}
          <FeatureBlock
            kicker="Pipeline"
            title="Private → Draft → Published"
            body="Every piece starts private. Share a draft link before you're ready. Schedule the publish. Roll back any time."
            preview={<PipelinePreview />}
          />

          {/* Reader feature */}
          <FeatureBlock
            kicker="Reader"
            title="Immersive reading, five paper tones"
            body="A full-bleed reader with drop caps, pull quotes, and five paper tones. Reading the way it should feel."
            preview={<ReaderPreview />}
          />
        </div>
      </section>

      {/* ══ Manifesto ════════════════════════════════════════════════════════ */}
      <section className="px-5 py-16 md:px-[60px] md:py-[80px]" style={{ borderTop: "1px solid #1C1815", maxWidth: 700, margin: "0 auto", textAlign: "center" }}>
        <div style={{ fontFamily: "var(--font-mono)", fontSize: 10, letterSpacing: "0.22em", textTransform: "uppercase", color: "#D4A24C", marginBottom: 24 }}>
          Manifesto
        </div>
        <blockquote style={{ fontFamily: "var(--font-display)", fontSize: "clamp(22px, 3vw, 34px)", fontWeight: 400, fontStyle: "italic", lineHeight: 1.35, color: "#C4BBA9", margin: "0 0 24px" }}>
          &ldquo;We believe the internet has enough shouting. Manifest is for the writers who still believe in the paragraph.&rdquo;
        </blockquote>
        <p style={{ fontFamily: "var(--font-serif)", fontSize: 15, lineHeight: 1.7, color: "#5C5648" }}>
          No feeds. No follower counts above the fold. No algorithmic discovery. Just you, the page, and the reader who chose to be here.
        </p>
      </section>

      {/* ══ Pricing ══════════════════════════════════════════════════════════ */}
      <section className="px-5 pt-16 pb-20 md:px-[60px] md:pt-[80px] md:pb-[100px]" style={{ borderTop: "1px solid #1C1815" }}>
        <div style={{ textAlign: "center", marginBottom: 56 }}>
          <div style={{ fontFamily: "var(--font-mono)", fontSize: 10, letterSpacing: "0.22em", textTransform: "uppercase", color: "#D4A24C", marginBottom: 16 }}>Pricing</div>
          <h2 style={{ fontFamily: "var(--font-display)", fontSize: 40, fontWeight: 500, letterSpacing: "-0.02em", color: "#F2EDE3", margin: 0 }}>
            Simple plans, no surprises
          </h2>
        </div>
        <div className="marketing-pricing-grid">
          <PricingCard
            tier="Reader"
            price="Free"
            features={["Read all public pieces", "Bookmark & highlight", "5 paper tones", "Follow writers"]}
          />
          <PricingCard
            tier="Writer"
            price="$8 / mo"
            accent
            features={["Everything in Reader", "Unlimited pages", "Draft sharing", "Scheduled publish", "Custom domain"]}
          />
          <PricingCard
            tier="Studio"
            price="$24 / mo"
            features={["Everything in Writer", "Margin notes", "Reader analytics", "Anthology volumes", "Priority support"]}
          />
        </div>
      </section>

      {/* ══ Footer ═══════════════════════════════════════════════════════════ */}
      <footer className="marketing-footer-grid px-5 py-10 md:px-[60px]" style={{ borderTop: "1px solid #1C1815", gap: 40 }}>
        <div>
          <div style={{ fontFamily: "var(--font-display)", fontSize: 18, fontWeight: 500, color: "#F2EDE3", marginBottom: 10 }}>
            <em>M</em>anifest<span style={{ color: "#D4A24C", fontFamily: "var(--font-serif)" }}>·</span>
          </div>
          <p style={{ fontFamily: "var(--font-serif)", fontSize: 13, color: "#5C5648", lineHeight: 1.65, maxWidth: 220, margin: 0 }}>
            A publishing platform for writers who care about the page.
          </p>
        </div>
        <FooterCol title="Product" links={[["Explore", "/explore"], ["How it works", "#"], ["Pricing", "#"]]} />
        <FooterCol title="Read"    links={[["Essays", "/explore"], ["Fiction", "/explore"], ["Poetry", "/explore"]]} />
        <FooterCol title="Company" links={[["About", "#"], ["Blog", "#"], ["Privacy", "/privacy"], ["Terms", "/terms"]]} />
      </footer>
    </main>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Sub-components
// ─────────────────────────────────────────────────────────────────────────────

function FeatureBlock({ kicker, title, body, preview }: { kicker: string; title: string; body: string; preview: React.ReactNode }) {
  return (
    <div style={{ background: "#1C1815", border: "1px solid #332C25", borderRadius: 4, overflow: "hidden" }}>
      {/* Preview area */}
      <div style={{ height: 220, background: "#26211C", display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
        {preview}
      </div>
      <div style={{ padding: "24px" }}>
        <div style={{ fontFamily: "var(--font-mono)", fontSize: 9.5, letterSpacing: "0.2em", textTransform: "uppercase", color: "#D4A24C", marginBottom: 10 }}>{kicker}</div>
        <h3 style={{ fontFamily: "var(--font-display)", fontSize: 20, fontWeight: 500, letterSpacing: "-0.01em", color: "#F2EDE3", margin: "0 0 10px" }}>{title}</h3>
        <p style={{ fontFamily: "var(--font-serif)", fontSize: 14, lineHeight: 1.65, color: "#8A8275", margin: 0 }}>{body}</p>
      </div>
    </div>
  );
}

function CanvasPreview() {
  return (
    <div style={{ width: "80%", height: 160, background: "#F2EDE3", borderRadius: 2, boxShadow: "0 8px 24px rgba(0,0,0,0.5)", position: "relative", padding: 16 }}>
      <div style={{ height: 6, background: "#14110F", borderRadius: 2, marginBottom: 6, width: "60%" }} />
      <div style={{ height: 4, background: "#8A8275", borderRadius: 2, marginBottom: 4, width: "90%" }} />
      <div style={{ height: 4, background: "#8A8275", borderRadius: 2, marginBottom: 4, width: "80%" }} />
      <div style={{ height: 4, background: "#8A8275", borderRadius: 2, marginBottom: 12, width: "85%" }} />
      <div style={{ width: "45%", height: 50, background: "#EDE2CD", borderRadius: 2, float: "right", marginLeft: 10 }} />
      <div style={{ height: 4, background: "#C4BBA9", borderRadius: 2, marginBottom: 4, width: "50%" }} />
      <div style={{ height: 4, background: "#C4BBA9", borderRadius: 2, width: "45%" }} />
    </div>
  );
}

function PipelinePreview() {
  return (
    <div style={{ display: "flex", gap: 8, padding: "0 16px" }}>
      {[
        { label: "PRIVATE", color: "#8A8275", bg: "rgba(138,130,117,0.14)" },
        { label: "DRAFT",   color: "#A8C29F", bg: "rgba(122,148,114,0.14)" },
        { label: "SCHED.",  color: "#D4A24C", bg: "rgba(212,162,76,0.14)" },
        { label: "PUBLIC",  color: "#E08263", bg: "rgba(199,90,58,0.16)" },
      ].map((s) => (
        <div key={s.label} style={{ flex: 1, background: "#1C1815", border: "1px solid #332C25", borderRadius: 4, padding: "10px 8px", textAlign: "center" }}>
          <div style={{ width: 6, height: 6, borderRadius: 99, background: s.color, margin: "0 auto 6px" }} />
          <div style={{ fontFamily: "var(--font-mono)", fontSize: 8, letterSpacing: "0.1em", color: s.color }}>{s.label}</div>
          <div style={{ marginTop: 8, height: 28, background: s.bg, borderRadius: 3 }} />
          <div style={{ marginTop: 4, height: 28, background: s.bg, borderRadius: 3, opacity: 0.5 }} />
        </div>
      ))}
    </div>
  );
}

function ReaderPreview() {
  return (
    <div style={{ width: "80%", height: 160, background: "#EDE2CD", borderRadius: 2, boxShadow: "0 8px 24px rgba(0,0,0,0.5)", padding: "14px 18px", position: "relative" }}>
      <div style={{ fontFamily: "var(--font-display)", fontSize: 40, float: "left", lineHeight: 0.85, paddingRight: 6, color: "#3D2E1F", fontWeight: 500 }}>T</div>
      <div style={{ fontSize: 9, lineHeight: 1.7, color: "#3D2E1F", fontFamily: "Georgia, serif" }}>
        he road bent twice before the house and we both knew it would, the way you know a hymn before the first note.
      </div>
      <div style={{ position: "absolute", bottom: 8, left: 18, right: 18, height: 2, background: "rgba(61,46,31,0.08)" }}>
        <div style={{ width: "38%", height: "100%", background: "#D4A24C" }} />
      </div>
    </div>
  );
}

function PricingCard({ tier, price, features, accent = false }: { tier: string; price: string; features: string[]; accent?: boolean }) {
  return (
    <div style={{
      background:   accent ? "rgba(212,162,76,0.06)" : "#1C1815",
      border:       accent ? "1px solid rgba(212,162,76,0.3)" : "1px solid #332C25",
      borderRadius: 4,
      padding:      "32px 28px",
    }}>
      <div style={{ fontFamily: "var(--font-mono)", fontSize: 10, letterSpacing: "0.18em", textTransform: "uppercase", color: accent ? "#D4A24C" : "#5C5648", marginBottom: 12 }}>{tier}</div>
      <div style={{ fontFamily: "var(--font-display)", fontSize: 36, fontWeight: 500, letterSpacing: "-0.02em", color: "#F2EDE3", marginBottom: 24 }}>{price}</div>
      <ul style={{ listStyle: "none", padding: 0, margin: "0 0 28px", display: "flex", flexDirection: "column", gap: 10 }}>
        {features.map((f) => (
          <li key={f} style={{ display: "flex", alignItems: "center", gap: 8, fontFamily: "var(--font-sans)", fontSize: 13.5, color: "#C4BBA9" }}>
            <span style={{ width: 5, height: 5, borderRadius: 99, background: accent ? "#D4A24C" : "#5C5648", flexShrink: 0, display: "inline-block" }} />
            {f}
          </li>
        ))}
      </ul>
      <a
        href="/signup"
        style={{
          display:      "block",
          textAlign:    "center",
          padding:      "11px 0",
          borderRadius: 99,
          background:   accent ? "#D4A24C" : "transparent",
          border:       accent ? "none" : "1px solid #332C25",
          color:        accent ? "#14110F" : "#C4BBA9",
          fontFamily:   "var(--font-sans)",
          fontSize:     13,
          fontWeight:   accent ? 500 : 400,
          textDecoration: "none",
        }}
      >
        {accent ? "Start for free" : "Get started"}
      </a>
    </div>
  );
}

function FooterCol({ title, links }: { title: string; links: [string, string][] }) {
  return (
    <div>
      <div style={{ fontFamily: "var(--font-mono)", fontSize: 9.5, letterSpacing: "0.18em", textTransform: "uppercase", color: "#5C5648", marginBottom: 14 }}>{title}</div>
      <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: 10 }}>
        {links.map(([label, href]) => (
          <li key={label}>
            <a href={href} style={{ fontFamily: "var(--font-sans)", fontSize: 13, color: "#8A8275", textDecoration: "none" }}>
              {label}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Styles
// ─────────────────────────────────────────────────────────────────────────────

const navLink: React.CSSProperties = {
  fontFamily:    "var(--font-sans)",
  fontSize:      13.5,
  color:         "#8A8275",
  textDecoration: "none",
};
