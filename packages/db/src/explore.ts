import type { Document } from "@manifest/types";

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

export function hasFirebaseDiscovery(): boolean {
  return Boolean(process.env.FIREBASE_PROJECT_ID ?? process.env.GCLOUD_PROJECT ?? process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID);
}
