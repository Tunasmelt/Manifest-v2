"use client";

import { useState, useEffect, useTransition, useRef } from "react";
import type { Database } from "@manifest/db/types";
import { updateProfileData, uploadAvatar } from "@/lib/actions/profile";

type Profile = Pick<Database["public"]["Tables"]["profiles"]["Row"], "username" | "display_name" | "avatar_url" | "bio">;
type Section = "profile" | "writing" | "reading";

const SECTIONS: { id: Section; label: string }[] = [
  { id: "profile", label: "Profile" },
  { id: "writing", label: "Writing defaults" },
  { id: "reading", label: "Reading defaults" },
];

// ─────────────────────────────────────────────────────────────────────────────

export function SettingsShell({ section: initialSection, profile }: { section: Section; profile: Profile }) {
  const [section, setSection] = useState<Section>(initialSection);

  return (
    <div className="max-w-3xl mx-auto px-6 py-12">
      <div style={{ marginBottom: 32 }}>
        <p style={{ fontFamily: "var(--font-mono)", fontSize: 10, letterSpacing: "0.15em", textTransform: "uppercase", color: "#5C5648", marginBottom: 6 }}>Settings</p>
        <h1 style={{ fontFamily: "var(--font-display)", fontStyle: "italic", fontSize: 26, fontWeight: 400, color: "#F2EDE3", margin: 0 }}>
          Account &amp; preferences.
        </h1>
      </div>

      <div className="flex flex-col sm:flex-row gap-6 sm:gap-8 items-start">
        {/* Sidebar */}
        <nav className="flex sm:flex-col gap-1 w-full sm:w-40 sm:shrink-0 overflow-x-auto pb-1 sm:pb-0">
          {SECTIONS.map((s) => (
            <button
              key={s.id}
              onClick={() => setSection(s.id)}
              className="shrink-0 sm:w-full text-left"
              style={{
                padding:    "8px 12px",
                borderRadius: 6,
                fontFamily: "var(--font-sans)",
                fontSize:   13,
                color:      section === s.id ? "#F2EDE3" : "#8A8275",
                background: section === s.id ? "#1C1815" : "transparent",
                border:     "none",
                cursor:     "pointer",
                whiteSpace: "nowrap",
                transition: "color 0.15s, background 0.15s",
              }}
            >
              {s.label}
            </button>
          ))}

          <div className="hidden sm:block" style={{ margin: "16px 0", borderTop: "1px solid #1C1815" }} />

          <a
            href="/explore"
            className="shrink-0 sm:w-full"
            style={{ display: "block", padding: "8px 12px", fontFamily: "var(--font-sans)", fontSize: 13, color: "#5C5648", textDecoration: "none", borderRadius: 6, whiteSpace: "nowrap" }}
          >
            ← Back
          </a>
        </nav>

        {/* Content */}
        <div style={{ flex: 1, minWidth: 0 }}>
          {section === "profile" && <ProfileSection profile={profile} />}
          {section === "writing" && <WritingSection />}
          {section === "reading" && <ReadingSection />}
        </div>
      </div>
    </div>
  );
}

// ── ProfileSection ─────────────────────────────────────────────────────────────

function ProfileSection({ profile }: { profile: Profile }) {
  const [displayName, setDisplayName] = useState(profile.display_name ?? "");
  const [bio,         setBio]         = useState(profile.bio ?? "");
  const [avatarUrl,   setAvatarUrl]   = useState(profile.avatar_url ?? null);
  const [saved,       setSaved]       = useState(false);
  const [error,       setError]       = useState<string | null>(null);
  const [avatarErr,   setAvatarErr]   = useState<string | null>(null);
  const [avatarBusy,  setAvatarBusy]  = useState(false);
  const [pending,     startTransition] = useTransition();
  const fileInputRef = useRef<HTMLInputElement>(null);

  async function handleAvatarChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setAvatarErr(null);
    setAvatarBusy(true);
    const fd = new FormData();
    fd.append("file", file);
    const result = await uploadAvatar(fd);
    setAvatarBusy(false);
    if ("error" in result) {
      setAvatarErr(result.error);
    } else {
      setAvatarUrl(result.url);
    }
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  function handleSave() {
    setError(null);
    startTransition(async () => {
      const result = await updateProfileData({ displayName, bio });
      if (result && "error" in result) {
        setError(result.error);
      } else {
        setSaved(true);
        setTimeout(() => setSaved(false), 2500);
      }
    });
  }

  return (
    <div>
      <SectionHeading title="Profile" subtitle="How others see you on Manifest." />

      {/* Avatar */}
      <Field label="Avatar">
        <div style={{ display: "flex", alignItems: "center", gap: 16, marginBottom: 4 }}>
          {/* Circle preview */}
          <div
            style={{
              width:        64,
              height:       64,
              borderRadius: "50%",
              background:   avatarUrl
                ? `url(${avatarUrl}) center/cover`
                : "#1C1815",
              border:       "1px solid #332C25",
              flexShrink:   0,
              overflow:     "hidden",
              display:      "flex",
              alignItems:   "center",
              justifyContent: "center",
            }}
          >
            {!avatarUrl && (
              <span style={{ fontFamily: "var(--font-sans)", fontSize: 22, color: "#3A342C" }}>
                {(profile.display_name[0] ?? "?").toUpperCase()}
              </span>
            )}
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {/* Hidden file input */}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              style={{ display: "none" }}
              onChange={(e) => void handleAvatarChange(e)}
            />
            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={avatarBusy}
              style={{
                ...inputStyle,
                width:    "auto",
                padding:  "6px 14px",
                cursor:   avatarBusy ? "wait" : "pointer",
                color:    avatarBusy ? "#5C5648" : "#C4BBA9",
                opacity:  avatarBusy ? 0.7 : 1,
                fontSize: 12,
              }}
            >
              {avatarBusy ? "Uploading…" : avatarUrl ? "Change avatar" : "Upload avatar"}
            </button>
            <span style={{ fontFamily: "var(--font-sans)", fontSize: 11, color: "#5C5648" }}>
              JPG, PNG or WebP · max 5 MB
            </span>
          </div>
        </div>
        {avatarErr && (
          <p style={{ fontFamily: "var(--font-sans)", fontSize: 12, color: "#C75A3A", margin: "4px 0 0" }}>
            {avatarErr}
          </p>
        )}
      </Field>

      <Field label="Username" hint="Cannot be changed.">
        <input type="text" value={`@${profile.username}`} readOnly style={{ ...inputStyle, opacity: 0.4, cursor: "not-allowed" }} />
      </Field>

      <Field label="Display name">
        <input type="text" value={displayName} onChange={(e) => setDisplayName(e.target.value)} maxLength={60} style={inputStyle} />
      </Field>

      <Field label="Bio" hint="Up to 300 characters.">
        <textarea value={bio} onChange={(e) => setBio(e.target.value)} rows={3} maxLength={300} style={{ ...inputStyle, resize: "vertical", height: "auto" }} />
      </Field>

      {error && (
        <p style={{ fontFamily: "var(--font-sans)", fontSize: 12, color: "#C75A3A", marginBottom: 12 }}>{error}</p>
      )}

      <SaveButton saved={saved} pending={pending} onClick={handleSave} />
    </div>
  );
}

// ── WritingSection (localStorage-backed) ───────────────────────────────────────

const PRESET_OPTIONS = [
  { value: "novel",    label: "Novel",    hint: "Source Serif 4 · 17px · 1.75" },
  { value: "journal",  label: "Journal",  hint: "Fraunces · 16px · 1.65" },
  { value: "magazine", label: "Magazine", hint: "Geist · 15px · 1.55" },
] as const;

const FORMAT_OPTIONS = [
  { value: "portrait",  label: "Portrait",  hint: "8.5 × 11 ratio" },
  { value: "landscape", label: "Landscape", hint: "16 × 9 ratio" },
  { value: "square",    label: "Square",    hint: "1 × 1 ratio" },
] as const;

function WritingSection() {
  const [preset, setPreset] = useState("novel");
  const [format, setFormat] = useState("portrait");
  const [goal,   setGoal]   = useState(500);
  const [saved,  setSaved]  = useState(false);

  // Load from localStorage on mount
  useEffect(() => {
    try {
      setPreset(localStorage.getItem("mf_preset") ?? "novel");
      setFormat(localStorage.getItem("mf_format") ?? "portrait");
      setGoal(parseInt(localStorage.getItem("mf_goal") ?? "500", 10));
    } catch { /* storage disabled */ }
  }, []);

  function handleSave() {
    try {
      localStorage.setItem("mf_preset", preset);
      localStorage.setItem("mf_format", format);
      localStorage.setItem("mf_goal", String(goal));
    } catch { /* storage disabled */ }
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  }

  return (
    <div>
      <SectionHeading title="Writing defaults" subtitle="Applied to every new document you create." />

      <Field label="Typography preset">
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {PRESET_OPTIONS.map((o) => (
            <OptionCard key={o.value} active={preset === o.value} label={o.label} hint={o.hint} onClick={() => setPreset(o.value)} />
          ))}
        </div>
      </Field>

      <Field label="Default format">
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {FORMAT_OPTIONS.map((o) => (
            <OptionCard key={o.value} active={format === o.value} label={o.label} hint={o.hint} onClick={() => setFormat(o.value)} />
          ))}
        </div>
      </Field>

      <Field label="Daily word goal" hint="Shown in focus mode.">
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <input
            type="number"
            value={goal}
            onChange={(e) => setGoal(Math.max(50, Math.min(10000, parseInt(e.target.value, 10) || 500)))}
            min={50} max={10000} step={50}
            style={{ ...inputStyle, width: 100 }}
          />
          <span style={{ fontFamily: "var(--font-mono)", fontSize: 10, color: "#5C5648", letterSpacing: "0.08em" }}>words / day</span>
        </div>
      </Field>

      <SaveButton saved={saved} pending={false} onClick={handleSave} />
    </div>
  );
}

// ── ReadingSection (localStorage-backed) ───────────────────────────────────────

const TONE_OPTIONS = [
  { value: "cream",    label: "Cream",     swatch: "#F8F1E0" },
  { value: "sepia",    label: "Sepia",     swatch: "#EDE2CD" },
  { value: "paper",    label: "Paper",     swatch: "#E8E0D0" },
  { value: "night",    label: "Night",     swatch: "#262320" },
  { value: "truedark", label: "True Dark", swatch: "#0D0B09" },
] as const;

function ReadingSection() {
  const [tone,  setTone]  = useState("sepia");
  const [size,  setSize]  = useState(18);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    try {
      setTone(localStorage.getItem("mf_tone") ?? "sepia");
      setSize(parseInt(localStorage.getItem("mf_fontsize") ?? "18", 10));
    } catch { /* storage disabled */ }
  }, []);

  function handleSave() {
    try {
      localStorage.setItem("mf_tone", tone);
      localStorage.setItem("mf_fontsize", String(size));
    } catch { /* storage disabled */ }
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  }

  return (
    <div>
      <SectionHeading title="Reading defaults" subtitle="Your preferred paper tone and font size when opening a document." />

      <Field label="Paper tone">
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {TONE_OPTIONS.map((o) => (
            <button
              key={o.value}
              onClick={() => setTone(o.value)}
              style={{
                display: "flex", alignItems: "center", gap: 8, padding: "7px 12px",
                borderRadius: 8, cursor: "pointer",
                border: `1px solid ${tone === o.value ? "#D4A24C" : "#332C25"}`,
                background: tone === o.value ? "rgba(212,162,76,0.08)" : "transparent",
              }}
            >
              <div style={{ width: 14, height: 14, borderRadius: "50%", background: o.swatch, border: "1px solid rgba(255,255,255,0.1)", flexShrink: 0 }} />
              <span style={{ fontFamily: "var(--font-sans)", fontSize: 12, color: tone === o.value ? "#D4A24C" : "#C4BBA9" }}>{o.label}</span>
            </button>
          ))}
        </div>
      </Field>

      <Field label="Font size">
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <button onClick={() => setSize((s) => Math.max(12, s - 1))} style={smallBtn}>−</button>
          <span style={{ fontFamily: "var(--font-mono)", fontSize: 14, color: "#F2EDE3", minWidth: 40, textAlign: "center" }}>{size}px</span>
          <button onClick={() => setSize((s) => Math.min(28, s + 1))} style={smallBtn}>+</button>
        </div>
      </Field>

      <SaveButton saved={saved} pending={false} onClick={handleSave} />
    </div>
  );
}

// ── Shared ─────────────────────────────────────────────────────────────────────

function SectionHeading({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div style={{ marginBottom: 28, paddingBottom: 20, borderBottom: "1px solid #1C1815" }}>
      <h2 style={{ fontFamily: "var(--font-sans)", fontSize: 16, fontWeight: 500, color: "#F2EDE3", margin: "0 0 4px" }}>{title}</h2>
      <p style={{ fontFamily: "var(--font-sans)", fontSize: 12, color: "#5C5648", margin: 0 }}>{subtitle}</p>
    </div>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div style={{ marginBottom: 24 }}>
      <label style={{ display: "block", fontFamily: "var(--font-sans)", fontSize: 12, fontWeight: 500, color: "#C4BBA9", marginBottom: 6 }}>
        {label}
        {hint && <span style={{ fontWeight: 400, color: "#5C5648", marginLeft: 6 }}>— {hint}</span>}
      </label>
      {children}
    </div>
  );
}

function OptionCard({ active, label, hint, onClick }: { active: boolean; label: string; hint: string; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      style={{
        padding: "7px 14px", borderRadius: 8, cursor: "pointer", textAlign: "left",
        border: `1px solid ${active ? "#D4A24C" : "#332C25"}`,
        background: active ? "rgba(212,162,76,0.08)" : "transparent",
      }}
    >
      <p style={{ fontFamily: "var(--font-sans)", fontSize: 12, fontWeight: 500, color: active ? "#D4A24C" : "#C4BBA9", margin: 0 }}>{label}</p>
      <p style={{ fontFamily: "var(--font-mono)", fontSize: 9, color: "#5C5648", margin: "2px 0 0", letterSpacing: "0.06em" }}>{hint}</p>
    </button>
  );
}

function SaveButton({ saved, pending, onClick }: { saved: boolean; pending: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      disabled={pending}
      style={{
        padding: "8px 20px", borderRadius: 8, border: "none", cursor: pending ? "wait" : "pointer",
        fontFamily: "var(--font-sans)", fontSize: 13, fontWeight: 500,
        background: saved ? "#2A3022" : "#D4A24C",
        color: saved ? "#7A9472" : "#14110F",
        opacity: pending ? 0.7 : 1,
        transition: "background 0.2s, color 0.2s",
      }}
    >
      {saved ? "Saved ✓" : pending ? "Saving…" : "Save changes"}
    </button>
  );
}

const inputStyle: React.CSSProperties = {
  display: "block", width: "100%", padding: "8px 12px",
  background: "#1C1815", border: "1px solid #332C25", borderRadius: 8,
  fontFamily: "var(--font-sans)", fontSize: 13, color: "#F2EDE3", outline: "none",
};

const smallBtn: React.CSSProperties = {
  width: 32, height: 32, display: "flex", alignItems: "center", justifyContent: "center",
  background: "#1C1815", border: "1px solid #332C25", borderRadius: 6,
  color: "#C4BBA9", fontSize: 16, cursor: "pointer",
};
