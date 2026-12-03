import type { CanvasFormat, ContentState, TypographyPreset } from "@manifest/types";

export interface DocumentView {
  id: string;
  title: string;
  format: CanvasFormat;
  typography_preset: TypographyPreset;
  content_state: ContentState;
  word_count: number;
  page_count: number;
  cover_image_url: string | null;
  scheduled_publish_at: string | null;
  draft_token: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProfileView {
  id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  bio: string | null;
}

export interface AnthologyView {
  id: string;
  owner_id: string;
  title: string;
  tagline: string | null;
  cover_image_url: string | null;
  content_state: ContentState;
  created_at: string;
  updated_at: string;
}
