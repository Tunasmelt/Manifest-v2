import type { Metadata } from "next";
import "./globals.css";
import { Toaster } from "@/components/ui/Toaster";

export const metadata: Metadata = {
  title: { default: "Manifest", template: "%s — Manifest" },
  description: "Write, design, and share your pages with the world.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        {/* Preconnect to Google Fonts CDN */}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />

        {/*
          Design type system:
          - Figtree:         UI sans (soft, rounded curves)
          - Fraunces:        display / headings / wordmark / drop caps, SOFT axis at 100
          - DM Mono:         monospace (kickers, labels)
          - Source Serif 4:  body serif (canvas + reader body text)
          - Geist:           magazine typography preset only
        */}
        <link
          href="https://fonts.googleapis.com/css2?family=Source+Serif+4:ital,opsz,wght@0,8..60,300..700;1,8..60,300..700&family=Fraunces:ital,opsz,wght,SOFT,WONK@0,9..144,300..700,0..100,0..1;1,9..144,300..700,0..100,0..1&family=Figtree:ital,wght@0,300..800;1,300..800&family=DM+Mono:wght@400;500&family=Geist:wght@300..700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="antialiased">
        {children}
        <Toaster />
      </body>
    </html>
  );
}
