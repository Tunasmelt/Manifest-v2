import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Privacy Policy — Manifest",
  description: "How Manifest handles your data.",
};

export default function PrivacyPage() {
  return (
    <main style={{ background: "#0D0B09", minHeight: "100vh", color: "#C4BBA9" }}>
      <div style={{ maxWidth: 700, margin: "0 auto", padding: "80px 32px" }}>
        <p style={{ fontFamily: "var(--font-mono)", fontSize: 10, letterSpacing: "0.2em", textTransform: "uppercase", color: "#5C5648", marginBottom: 12 }}>
          Legal
        </p>
        <h1 style={{ fontFamily: "var(--font-display)", fontStyle: "italic", fontSize: 36, fontWeight: 400, color: "#F2EDE3", marginBottom: 8 }}>
          Privacy Policy
        </h1>
        <p style={{ fontFamily: "var(--font-mono)", fontSize: 11, color: "#5C5648", letterSpacing: "0.06em", marginBottom: 48 }}>
          Last updated: coming soon
        </p>
        <p style={{ fontFamily: "var(--font-serif)", fontSize: 17, lineHeight: 1.7, color: "#8A8275" }}>
          Manifest is currently in private beta. A full privacy policy will be published before the public launch.
          In the meantime, your data is stored securely via Firebase and is never sold to third parties.
        </p>
        <div style={{ marginTop: 48 }}>
          <Link href="/" style={{ fontFamily: "var(--font-mono)", fontSize: 11, letterSpacing: "0.1em", color: "#5C5648", textDecoration: "none" }}>
            ← Back to home
          </Link>
        </div>
      </div>
    </main>
  );
}
