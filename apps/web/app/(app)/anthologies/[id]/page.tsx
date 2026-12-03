import type { Metadata } from "next";
import { notFound }         from "next/navigation";
import { createServerClient, getUser } from "@/lib/supabase/server";

import { cache } from "react";
import { hasFirebaseDiscovery } from "@manifest/db/explore";
import { DocumentSchema } from "@manifest/types";
import { currentAccount, firebaseDb } from "@/lib/server/firebase";
import { readAnthology } from "../../../../../../functions/src/anthologies";
import { DbError } from "../../../../../../packages/db/src/errors";

const loadFirebaseAnthology = cache(async (id: string) => {
  if (!DocumentSchema.shape.id.safeParse(id).success) return null;
  const account = await currentAccount();
  try {
    const anthology = await readAnthology(firebaseDb(), id, account?.uid);
    return { anthology, isOwner: account?.uid === anthology.ownerId };
  } catch (error) {
    if (error instanceof DbError && error.kind === "not-found") return null;
    throw error;
  }
});

type Entry = {
  id:            string;
  position:      number;
  chapter_title: string | null;
  chapter_note:  string | null;
  doc: {
    id:              string;
    title:           string;
    format:          "portrait" | "landscape" | "square";
    word_count:      number;
    page_count:      number;
    cover_image_url: string | null;
  };
  author: {
    username:     string;
    display_name: string;
    avatar_url:   string | null;
  } | null;
};

type Props = { params: Promise<{ id: string }> };

// ── Metadata ──────────────────────────────────────────────────────────────────

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  if (hasFirebaseDiscovery()) {
    const loaded = await loadFirebaseAnthology(id);
    if (!loaded) return { title: "Anthology · Manifest", robots: { index: false } };
    return {
      title: loaded.anthology.title + " · Manifest",
      ...(loaded.anthology.tagline && { description: loaded.anthology.tagline }),
      robots: { index: loaded.anthology.contentState === "public" },
    };
  }
  const supabase = await createServerClient();
  const { data } = await supabase
    .from("anthologies")
    .select("title, tagline")
    .eq("id", id)
    .maybeSingle();
  if (!data) return { title: "Anthology · Manifest" };
  return {
    title:       `${data.title} · Manifest`,
    description: data.tagline ?? undefined,
  };
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default async function AnthologyPage({ params }: Props) {
  const { id } = await params;
  if (hasFirebaseDiscovery()) {
    const loaded = await loadFirebaseAnthology(id);
    if (!loaded) notFound();
    const { anthology, isOwner } = loaded;
    return renderAnthology({
      id: anthology.id, title: anthology.title, tagline: anthology.tagline ?? null,
      content_state: anthology.contentState, cover_image_url: anthology.coverImageUrl ?? null,
    }, isOwner, anthology.entries.map(entry => ({
      id: entry.documentId, position: entry.position,
      chapter_title: entry.chapterTitle ?? null, chapter_note: entry.chapterNote ?? null,
      doc: {
        id: entry.document.id, title: entry.document.title, format: entry.document.format,
        word_count: entry.document.wordCount, page_count: entry.document.pageCount,
        cover_image_url: entry.document.coverImageUrl ?? null,
      },
      author: entry.document.authorSummary ? {
        username: entry.document.authorSummary.username,
        display_name: entry.document.authorSummary.displayName,
        avatar_url: entry.document.authorSummary.avatarUrl ?? null,
      } : null,
    })));
  }
  const supabase = await createServerClient();
  const currentUser = await getUser();

  // Fetch anthology (RLS: public OR owner)
  const { data: anthology } = await supabase
    .from("anthologies")
    .select("id, owner_id, title, tagline, cover_image_url, content_state")
    .eq("id", id)
    .maybeSingle();

  if (!anthology) notFound();

  // Non-owners can't see private or draft anthologies
  const isOwner = currentUser?.id === anthology.owner_id;
  if (anthology.content_state !== "public" && !isOwner) notFound();

  // Fetch entries with document + author info
  const { data: rawEntries } = await supabase
    .from("anthology_entries")
    .select(`
      id, position, chapter_title, chapter_note,
      document_id,
      documents (
        id, title, format, word_count, page_count, cover_image_url, content_state,
        profiles:owner_id ( username, display_name, avatar_url )
      )
    `)
    .eq("anthology_id", id)
    .order("position", { ascending: true });

  // Normalize entries — filter to public docs only (non-owners can't see drafts)
  const entries: Entry[] = (rawEntries ?? []).flatMap((e) => {
    const docRaw = Array.isArray(e.documents) ? e.documents[0] : e.documents;
    if (!docRaw?.id) return [];
    if (!isOwner && docRaw.content_state !== "public") return [];

    const profileRaw = Array.isArray(docRaw.profiles)
      ? (docRaw.profiles[0] ?? null)
      : (docRaw.profiles ?? null);

    return [{
      id:            e.id,
      position:      e.position,
      chapter_title: e.chapter_title ?? null,
      chapter_note:  e.chapter_note  ?? null,
      doc: {
        id:              docRaw.id,
        title:           docRaw.title ?? "Untitled",
        format:          (docRaw.format ?? "portrait") as "portrait" | "landscape" | "square",
        word_count:      docRaw.word_count ?? 0,
        page_count:      docRaw.page_count ?? 0,
        cover_image_url: docRaw.cover_image_url ?? null,
      },
      author: profileRaw
        ? {
            username:     profileRaw.username,
            display_name: profileRaw.display_name ?? profileRaw.username,
            avatar_url:   profileRaw.avatar_url ?? null,
          }
        : null,
    }];
  });

  return renderAnthology(anthology, isOwner, entries);
}

function renderAnthology(
  anthology: {
    id: string; title: string; tagline: string | null; cover_image_url: string | null; content_state: string;
  },
  isOwner: boolean, entries: Entry[],
) {
  const firstDocId = entries[0]?.doc.id ?? null;

  // ── Render ──────────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen" style={{ background: "#14110F" }}>
      {/* Hero */}
      <div
        style={{
          position:   "relative",
          background: anthology.cover_image_url
            ? `linear-gradient(to bottom, rgba(20,17,15,0.4) 0%, rgba(20,17,15,1) 100%), url(${anthology.cover_image_url}) center/cover`
            : "linear-gradient(135deg, #1E1A16 0%, #14110F 100%)",
          paddingTop:    80,
          paddingBottom: 64,
        }}
      >
        <div className="max-w-2xl mx-auto px-6">
          {/* Back */}
          <a
            href="/explore"
            style={{ fontSize: 12, color: "#6B6560", fontFamily: "var(--font-mono)", textDecoration: "none", letterSpacing: "0.04em" }}
            className="hover:text-[#8A8275] transition-colors duration-150"
          >
            ← Explore
          </a>

          {/* State badge — owner only */}
          {isOwner && (
            <div style={{ marginTop: 20, marginBottom: 12 }}>
              <span
                style={{
                  display:       "inline-block",
                  fontSize:       10,
                  fontFamily:    "var(--font-mono)",
                  letterSpacing: "0.1em",
                  textTransform: "uppercase",
                  padding:       "2px 8px",
                  borderRadius:   4,
                  background:    anthology.content_state === "public"
                    ? "rgba(45,156,138,0.15)"
                    : anthology.content_state === "draft"
                      ? "rgba(212,162,76,0.15)"
                      : "rgba(92,86,72,0.2)",
                  color: anthology.content_state === "public"
                    ? "#2D9C8A"
                    : anthology.content_state === "draft"
                      ? "#D4A24C"
                      : "#8A8275",
                  border: `1px solid ${
                    anthology.content_state === "public"
                      ? "rgba(45,156,138,0.3)"
                      : anthology.content_state === "draft"
                        ? "rgba(212,162,76,0.3)"
                        : "rgba(92,86,72,0.3)"
                  }`,
                }}
              >
                {anthology.content_state}
              </span>
              <a
                href={`/studio/anthologies`}
                style={{ fontSize: 11, color: "#6B6560", fontFamily: "var(--font-mono)", textDecoration: "none", marginLeft: 12 }}
                className="hover:text-[#8A8275] transition-colors duration-150"
              >
                Edit in Studio →
              </a>
            </div>
          )}

          {/* Title */}
          <h1
            style={{
              fontFamily:    "var(--font-serif)",
              fontSize:       42,
              color:         "#E8E0D0",
              fontWeight:    700,
              lineHeight:    1.15,
              letterSpacing: "-0.02em",
              marginTop:     isOwner ? 0 : 28,
              marginBottom:  anthology.tagline ? 16 : 32,
            }}
          >
            {anthology.title}
          </h1>

          {/* Tagline */}
          {anthology.tagline && (
            <p
              style={{
                fontSize:   17,
                color:      "#8A8275",
                fontFamily: "var(--font-serif)",
                fontStyle:  "italic",
                lineHeight: 1.6,
                marginBottom: 32,
              }}
            >
              {anthology.tagline}
            </p>
          )}

          {/* Meta */}
          <p style={{ fontSize: 12, color: "#5C5648", fontFamily: "var(--font-mono)" }}>
            {entries.length} {entries.length === 1 ? "piece" : "pieces"}
            {entries.length > 0 && (() => {
              const totalWords = entries.reduce((s, e) => s + e.doc.word_count, 0);
              return totalWords > 0 ? <>{" · "}{Math.round(totalWords / 1000)}k words</> : null;
            })()}
          </p>

          {/* Begin Reading CTA */}
          {firstDocId && (
            <a
              href={`/read/${firstDocId}?anthology=${anthology.id}`}
              style={{
                display:       "inline-flex",
                alignItems:    "center",
                gap:           8,
                marginTop:     28,
                padding:       "10px 24px",
                borderRadius:  6,
                background:    "#D4A24C",
                color:         "#14110F",
                fontSize:      13,
                fontFamily:    "var(--font-mono)",
                fontWeight:    600,
                letterSpacing: "0.04em",
                textDecoration: "none",
                transition:    "background 0.15s",
              }}
              className="hover:brightness-110"
            >
              Begin Reading
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                <path d="M3 7h8M7.5 3.5L11 7l-3.5 3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
              </svg>
            </a>
          )}
        </div>
      </div>

      {/* Table of Contents */}
      <div className="max-w-2xl mx-auto px-6 pb-24">
        {entries.length === 0 ? (
          <p style={{ fontSize: 14, color: "#5C5648", fontFamily: "var(--font-mono)", textAlign: "center", paddingTop: 48 }}>
            {isOwner ? "No pieces added yet. Add some in the Studio." : "Nothing to read yet."}
          </p>
        ) : (
          <ol style={{ listStyle: "none", padding: 0, margin: 0 }}>
            {entries.map((entry, idx) => (
              <li
                key={entry.id}
                style={{
                  borderTop:  idx === 0 ? "1px solid rgba(92,86,72,0.2)" : undefined,
                  borderBottom: "1px solid rgba(92,86,72,0.2)",
                  padding:    "24px 0",
                }}
              >
                <a
                  href={`/read/${entry.doc.id}?anthology=${anthology.id}`}
                  style={{ textDecoration: "none", display: "block" }}
                  className="group"
                >
                  {/* Chapter number + title */}
                  <div style={{ display: "flex", alignItems: "baseline", gap: 16 }}>
                    <span
                      style={{
                        fontSize:      11,
                        fontFamily:    "var(--font-mono)",
                        color:         "#5C5648",
                        letterSpacing: "0.1em",
                        minWidth:      24,
                        flexShrink:    0,
                      }}
                    >
                      {String(idx + 1).padStart(2, "0")}
                    </span>
                    <div style={{ flex: 1 }}>
                      {/* Custom chapter title or doc title */}
                      <h2
                        style={{
                          fontSize:   17,
                          fontFamily: "var(--font-serif)",
                          color:      "#C4BBA9",
                          fontWeight: 600,
                          margin:     0,
                          lineHeight: 1.3,
                        }}
                        className="group-hover:text-[#E8E0D0] transition-colors duration-150"
                      >
                        {entry.chapter_title ?? entry.doc.title}
                      </h2>

                      {/* If chapter title differs from doc title, show doc title as subtitle */}
                      {entry.chapter_title && entry.chapter_title !== entry.doc.title && (
                        <p style={{ fontSize: 12, color: "#5C5648", fontFamily: "var(--font-mono)", margin: "4px 0 0" }}>
                          {entry.doc.title}
                        </p>
                      )}

                      {/* Chapter note */}
                      {entry.chapter_note && (
                        <p
                          style={{
                            fontSize:   13,
                            color:      "#6B6560",
                            fontFamily: "var(--font-serif)",
                            fontStyle:  "italic",
                            marginTop:  8,
                            lineHeight: 1.55,
                          }}
                        >
                          {entry.chapter_note}
                        </p>
                      )}

                      {/* Doc meta */}
                      <p style={{ fontSize: 11, color: "#5C5648", fontFamily: "var(--font-mono)", marginTop: 10 }}>
                        {entry.doc.word_count > 0
                          ? `${Math.ceil(entry.doc.word_count / 200)} min read`
                          : `${entry.doc.page_count} ${entry.doc.page_count === 1 ? "page" : "pages"}`
                        }
                        {" · "}
                        {entry.doc.format}
                      </p>
                    </div>

                    {/* Arrow */}
                    <svg
                      width="16" height="16" viewBox="0 0 16 16" fill="none"
                      style={{ color: "#5C5648", flexShrink: 0 }}
                      className="group-hover:text-[#8A8275] transition-colors duration-150"
                    >
                      <path d="M4 8h8M9 5l3 3-3 3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                    </svg>
                  </div>
                </a>
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  );
}

