"use client";

import Image from "next/image";
import type { Database } from "@manifest/db/types";

type Document = Pick<
  Database["public"]["Tables"]["documents"]["Row"],
  "id" | "title" | "format" | "word_count" | "page_count" | "cover_image_url" | "created_at"
> & { read_time_minutes?: number | null };

type Author = {
  username: string;
  display_name: string;
  avatar_url: string | null;
};

function formatEtr(wordCount: number, readTimeMinutes?: number | null) {
  const minutes = readTimeMinutes ?? Math.max(1, Math.round(wordCount / 200));
  return `${minutes} min read`;
}

const formatLabels = {
  portrait:  "Portrait",
  landscape: "Landscape",
  square:    "Square",
} as const;

export function DocumentCard({
  document: doc,
  author,
}: {
  document: Document;
  author?: Author | null;
}) {
  return (
    <a
      href={`/read/${doc.id}`}
      className="group block rounded-xl overflow-hidden transition-all"
      style={{
        background: "#1C1815",
        border:     "1px solid #332C25",
      }}
      onMouseEnter={(e) => {
        (e.currentTarget as HTMLElement).style.borderColor = "rgba(212,162,76,0.35)";
      }}
      onMouseLeave={(e) => {
        (e.currentTarget as HTMLElement).style.borderColor = "#332C25";
      }}
    >
      {/* Cover */}
      <div
        className="aspect-[3/2] overflow-hidden relative"
        style={{ background: "#26211C" }}
      >
        {doc.cover_image_url ? (
          <Image
            src={doc.cover_image_url}
            alt={doc.title ?? ""}
            fill
            className="object-cover group-hover:scale-[1.02] transition-transform duration-300"
            sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center">
            <span
              style={{
                fontFamily: "var(--font-display)",
                fontStyle:  "italic",
                fontSize:   36,
                color:      "#5C5648",
                userSelect: "none",
              }}
            >
              {doc.title[0]?.toUpperCase()}
            </span>
          </div>
        )}
      </div>

      {/* Meta */}
      <div className="p-4">
        <h3
          className="text-sm leading-snug line-clamp-2"
          style={{ fontFamily: "var(--font-serif)", color: "#C4BBA9" }}
        >
          {doc.title}
        </h3>

        {/* Author */}
        {author && (
          <div className="mt-2 flex items-center gap-1.5">
            {author.avatar_url ? (
              <Image
                src={author.avatar_url}
                alt={author.display_name ?? author.username}
                width={16}
                height={16}
                className="w-4 h-4 rounded-full object-cover"
                style={{ flexShrink: 0 }}
              />
            ) : (
              <div
                className="w-4 h-4 rounded-full flex items-center justify-center"
                style={{ background: "#332C25", flexShrink: 0 }}
              >
                <span style={{ fontSize: 8, color: "#8A8275" }}>
                  {(author.display_name[0] ?? author.username[0] ?? "?").toUpperCase()}
                </span>
              </div>
            )}
            <span
              style={{
                fontFamily:    "var(--font-mono)",
                fontSize:      10,
                color:         "#8A8275",
                letterSpacing: "0.03em",
                overflow:      "hidden",
                textOverflow:  "ellipsis",
                whiteSpace:    "nowrap",
              }}
            >
              {author.display_name || author.username}
            </span>
          </div>
        )}

        <div className="mt-2 flex items-center gap-2">
          <span
            className="text-xs px-2 py-0.5 rounded-full"
            style={{ color: "#8A8275", background: "rgba(51,44,37,0.6)", fontFamily: "var(--font-mono)", fontSize: 10, letterSpacing: "0.04em" }}
          >
            {formatLabels[doc.format]}
          </span>
          <span style={{ fontFamily: "var(--font-mono)", fontSize: 10, color: "#5C5648", letterSpacing: "0.04em" }}>
            {formatEtr(doc.word_count, doc.read_time_minutes)}
          </span>
          {doc.page_count > 1 && (
            <span style={{ fontFamily: "var(--font-mono)", fontSize: 10, color: "#5C5648", letterSpacing: "0.04em" }}>
              · {doc.page_count}p
            </span>
          )}
        </div>
      </div>
    </a>
  );
}
