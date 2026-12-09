import type { Document } from "@manifest/types";
import { DbError } from "./errors";

// FEAT-010 (ADR-008): POST /editor/discover commands of the Neon editor and their answers.
export type DiscoveredDocument = Omit<Document, "draftToken" | "collaborators"> & {
  publishedAt: string;
  authorSummary: { username: string; displayName: string; avatarUrl?: string };
};
export interface DiscoveryCursor { publishedAt: string; id: string }
export interface DiscoveryOptions {
  pageSize?: number;
  cursor?: DiscoveryCursor | null;
  mood?: string;
  readTime?: "short" | "medium" | "long";
  ownerId?: string;
  format?: Document["format"];
  publishedAfter?: string;
}
export interface DiscoveryPage { items: DiscoveredDocument[]; nextCursor: DiscoveryCursor | null }
export interface DiscoveredCollection {
  slug: string;
  title: string;
  tagline?: string;
  entries: { document: DiscoveredDocument; position: number; note?: string }[];
}
export interface CollectionSummary { slug: string; title: string; tagline?: string }
export interface DiscoveredProfile {
  profile: { id: string; username: string; displayName: string; avatarUrl?: string };
  followerCount: number;
  followingCount: number;
  following: boolean | null;
}
export interface FollowResult { following: boolean; followingCount: number; followerCount: number }

export type DiscoveryCommand =
  | ({ kind: "explore" } & DiscoveryOptions)
  | ({ kind: "search"; query: string } & DiscoveryOptions)
  | { kind: "collection"; slug: string }
  | { kind: "collections" }
  | { kind: "profile"; username: string }
  | { kind: "follow"; targetUid: string; following: boolean }
  | { kind: "followingFeed"; pageSize?: number };

export type DiscoveryResults = {
  explore: DiscoveryPage;
  search: DiscoveryPage;
  collection: DiscoveredCollection;
  collections: CollectionSummary[];
  profile: DiscoveredProfile;
  follow: FollowResult;
  followingFeed: DiscoveredDocument[];
};

/** Answers a POST /editor/discover response, or throws the DbError kind its status maps to. */
export async function discoveryAnswer<C extends DiscoveryCommand>(response: Response): Promise<DiscoveryResults[C["kind"]]> {
  const payload = await response.json().catch(() => null) as { data?: unknown; error?: unknown } | null;
  if (response.ok && payload && "data" in payload) return payload.data as DiscoveryResults[C["kind"]];
  const message = typeof payload?.error === "string" ? payload.error : "The Neon editor could not complete the request.";
  switch (response.status) {
    case 400: throw new DbError(message, "invalid");
    case 401:
    case 403: throw new DbError(message, "forbidden");
    case 404: throw new DbError(message, "not-found");
    case 409: throw new DbError(message, "conflict");
    case 429:
    case 502:
    case 503:
    case 504: throw new DbError(message, "network");
    default: throw new DbError(message, "unknown");
  }
}

export function discoveryCard(document: Omit<Document, "draftToken" | "collaborators">) {
  return {
    id: document.id,
    title: document.title,
    format: document.format,
    mood: document.mood ?? null,
    word_count: document.wordCount,
    page_count: document.pageCount,
    read_time_minutes: document.readTimeMinutes ?? null,
    cover_image_url: document.coverImageUrl ?? null,
    created_at: document.createdAt,
    updated_at: document.updatedAt,
    content_state: document.contentState,
    profiles: document.authorSummary
      ? {
        username: document.authorSummary.username,
        display_name: document.authorSummary.displayName,
        avatar_url: document.authorSummary.avatarUrl ?? null,
      }
      : null,
  };
}
