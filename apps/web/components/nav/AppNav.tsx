"use client";

import { useState, useEffect } from "react";
import { signOut } from "@/lib/actions/auth";
import { SearchPalette } from "@/components/search/SearchPalette";
import type { Database } from "@manifest/db/types";

type Profile = Pick<Database["public"]["Tables"]["profiles"]["Row"], "username" | "display_name" | "avatar_url">;

export function AppNav({ profile }: { profile: Profile }) {
  const initial = profile.display_name?.[0]?.toUpperCase() ?? profile.username[0]?.toUpperCase() ?? "?";
  const [searchOpen,  setSearchOpen]  = useState(false);
  const [mobileOpen,  setMobileOpen]  = useState(false);

  // ⌘K / Ctrl+K → open search
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        setSearchOpen((o) => !o);
      }
      if (e.key === "Escape") setMobileOpen(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Close mobile menu on route change (navigation)
  useEffect(() => {
    setMobileOpen(false);
  }, []);

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-ink4 bg-ink/95 backdrop-blur-sm">
        <nav className="max-w-6xl mx-auto px-6 h-14 flex items-center justify-between">

          {/* Wordmark */}
          <a
            href="/explore"
            className="flex items-baseline gap-0 shrink-0"
            style={{ fontFamily: "var(--font-display)", fontSize: 18, fontWeight: 500, letterSpacing: "-0.01em", color: "#F2EDE3", textDecoration: "none" }}
          >
            <span style={{ fontStyle: "italic" }}>M</span>anifest
            <span style={{ color: "#D4A24C", marginLeft: 1, fontFamily: "var(--font-serif)" }}>·</span>
          </a>

          {/* Center nav links — desktop only */}
          <div className="hidden md:flex items-center gap-6">
            <NavLink href="/explore">Explore</NavLink>
            <NavLink href="/create">Create</NavLink>
            <NavLink href="/studio">Studio</NavLink>
            <NavLink href="/dashboard">Dashboard</NavLink>
          </div>

          {/* Right: search + new page CTA + profile + hamburger */}
          <div className="flex items-center gap-3">
            {/* Search trigger */}
            <button
              onClick={() => setSearchOpen(true)}
              aria-label="Search (⌘K)"
              title="Search (⌘K)"
              style={{
                display:     "flex",
                alignItems:  "center",
                gap:         8,
                padding:     "5px 10px",
                background:  "#1C1815",
                border:      "1px solid #332C25",
                borderRadius: 8,
                cursor:      "pointer",
                transition:  "border-color 0.15s",
              }}
              onMouseEnter={(e) => ((e.currentTarget as HTMLElement).style.borderColor = "#5C5648")}
              onMouseLeave={(e) => ((e.currentTarget as HTMLElement).style.borderColor = "#332C25")}
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" style={{ color: "#5C5648" }}>
                <circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="1.5" />
                <path d="m16.5 16.5 3.5 3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              </svg>
              <span className="hidden sm:block" style={{ fontFamily: "var(--font-mono)", fontSize: 10, color: "#5C5648", letterSpacing: "0.08em" }}>⌘K</span>
            </button>

            <a
              href="/create"
              className="hidden sm:flex items-center gap-1.5 px-3.5 py-1.5 text-sm font-medium rounded-lg transition-colors shrink-0"
              style={{ background: "#D4A24C", color: "#14110F", fontFamily: "var(--font-sans)" }}
            >
              <PlusIcon />
              New
            </a>

            {/* Profile dropdown — desktop */}
            <div className="relative group hidden md:block">
              <button
                className="flex items-center gap-2 rounded-lg px-2 py-1.5 transition-colors hover:bg-ink3"
                aria-label={`@${profile.username}'s profile`}
              >
                <div
                  className="w-7 h-7 rounded-full flex items-center justify-center overflow-hidden shrink-0"
                  style={{ background: "#7A2E26" }}
                >
                  {profile.avatar_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={profile.avatar_url}
                      alt={profile.display_name ?? profile.username}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span style={{ fontSize: 12, fontWeight: 500, color: "#F2EDE3", fontFamily: "var(--font-serif)" }}>
                      {initial}
                    </span>
                  )}
                </div>
                <span
                  className="hidden sm:block text-sm"
                  style={{ color: "#C4BBA9", fontFamily: "var(--font-sans)" }}
                >
                  @{profile.username}
                </span>
              </button>

              {/* Dropdown — opens on hover OR focus-within */}
              <div
                className="absolute right-0 top-full mt-1 w-48 rounded-xl overflow-hidden opacity-0 invisible group-hover:opacity-100 group-hover:visible group-focus-within:opacity-100 group-focus-within:visible transition-all"
                style={{
                  background: "#1C1815",
                  border: "1px solid #332C25",
                  boxShadow: "0 12px 32px rgba(0,0,0,0.5)",
                }}
              >
                <div className="p-1">
                  <DropdownLink href={`/profile/${profile.username}`}>Your profile</DropdownLink>
                  <DropdownLink href="/studio">Studio</DropdownLink>
                  <DropdownLink href="/dashboard">Dashboard</DropdownLink>
                  <DropdownLink href="/settings/profile">Settings</DropdownLink>
                  <div className="my-1" style={{ borderTop: "1px solid #332C25" }} />
                  <form action={signOut}>
                    <button
                      type="submit"
                      className="w-full text-left px-3 py-2 text-sm rounded-lg transition-colors"
                      style={{ color: "#8A8275", fontFamily: "var(--font-sans)" }}
                      onMouseEnter={(e) => {
                        (e.currentTarget as HTMLElement).style.background = "#26211C";
                        (e.currentTarget as HTMLElement).style.color = "#F2EDE3";
                      }}
                      onMouseLeave={(e) => {
                        (e.currentTarget as HTMLElement).style.background = "transparent";
                        (e.currentTarget as HTMLElement).style.color = "#8A8275";
                      }}
                    >
                      Sign out
                    </button>
                  </form>
                </div>
              </div>
            </div>

            {/* Hamburger — mobile only */}
            <button
              className="md:hidden flex items-center justify-center w-8 h-8 rounded-lg"
              style={{ background: mobileOpen ? "#1C1815" : "transparent", border: "1px solid", borderColor: mobileOpen ? "#332C25" : "transparent" }}
              onClick={() => setMobileOpen((o) => !o)}
              aria-label={mobileOpen ? "Close menu" : "Open menu"}
              aria-expanded={mobileOpen}
            >
              {mobileOpen ? (
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                  <path d="M3 3l10 10M13 3L3 13" stroke="#C4BBA9" strokeWidth="1.5" strokeLinecap="round" />
                </svg>
              ) : (
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                  <path d="M2 5h12M2 8h12M2 11h12" stroke="#C4BBA9" strokeWidth="1.5" strokeLinecap="round" />
                </svg>
              )}
            </button>
          </div>
        </nav>

        {/* Mobile drawer */}
        {mobileOpen && (
          <div
            className="md:hidden border-t border-ink4"
            style={{ background: "#14110F" }}
          >
            <div className="px-6 py-4 flex flex-col gap-1">
              <MobileNavLink href="/explore"   onClick={() => setMobileOpen(false)}>Explore</MobileNavLink>
              <MobileNavLink href="/create"    onClick={() => setMobileOpen(false)}>Create</MobileNavLink>
              <MobileNavLink href="/studio"    onClick={() => setMobileOpen(false)}>Studio</MobileNavLink>
              <MobileNavLink href="/dashboard" onClick={() => setMobileOpen(false)}>Dashboard</MobileNavLink>

              <div style={{ borderTop: "1px solid #1C1815", margin: "8px 0" }} />

              <MobileNavLink href={`/profile/${profile.username}`} onClick={() => setMobileOpen(false)}>Your profile</MobileNavLink>
              <MobileNavLink href="/settings/profile"             onClick={() => setMobileOpen(false)}>Settings</MobileNavLink>

              <div style={{ marginTop: 8 }}>
                <form action={signOut}>
                  <button
                    type="submit"
                    className="w-full text-left px-3 py-2.5 rounded-lg text-sm"
                    style={{ color: "#8A8275", fontFamily: "var(--font-sans)", background: "transparent", border: "none", cursor: "pointer" }}
                  >
                    Sign out
                  </button>
                </form>
              </div>
            </div>
          </div>
        )}
      </header>

      <SearchPalette open={searchOpen} onClose={() => setSearchOpen(false)} />
    </>
  );
}

function NavLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a
      href={href}
      className="text-sm transition-colors"
      style={{ color: "#8A8275", fontFamily: "var(--font-sans)", textDecoration: "none" }}
      onMouseEnter={(e) => ((e.currentTarget as HTMLElement).style.color = "#F2EDE3")}
      onMouseLeave={(e) => ((e.currentTarget as HTMLElement).style.color = "#8A8275")}
    >
      {children}
    </a>
  );
}

function MobileNavLink({ href, children, onClick }: { href: string; children: React.ReactNode; onClick: () => void }) {
  return (
    <a
      href={href}
      onClick={onClick}
      className="block px-3 py-2.5 rounded-lg text-sm transition-colors"
      style={{ color: "#C4BBA9", fontFamily: "var(--font-sans)", textDecoration: "none" }}
      onMouseEnter={(e) => {
        (e.currentTarget as HTMLElement).style.background = "#1C1815";
        (e.currentTarget as HTMLElement).style.color = "#F2EDE3";
      }}
      onMouseLeave={(e) => {
        (e.currentTarget as HTMLElement).style.background = "transparent";
        (e.currentTarget as HTMLElement).style.color = "#C4BBA9";
      }}
    >
      {children}
    </a>
  );
}

function DropdownLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a
      href={href}
      className="block px-3 py-2 text-sm rounded-lg transition-colors"
      style={{ color: "#C4BBA9", fontFamily: "var(--font-sans)", textDecoration: "none" }}
      onMouseEnter={(e) => {
        (e.currentTarget as HTMLElement).style.background = "#26211C";
        (e.currentTarget as HTMLElement).style.color = "#F2EDE3";
      }}
      onMouseLeave={(e) => {
        (e.currentTarget as HTMLElement).style.background = "transparent";
        (e.currentTarget as HTMLElement).style.color = "#C4BBA9";
      }}
    >
      {children}
    </a>
  );
}

function PlusIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
      <path d="M7 2v10M2 7h10" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}
