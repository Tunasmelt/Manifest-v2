"use server";

import { redirect } from "next/navigation";
import { createServerClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";
import { validateImageFile } from "@/lib/validate-image";

// Guard: only allow relative paths within our origin
function sanitiseNext(value: string | null | undefined, fallback = "/explore"): string {
  if (!value) return fallback;
  if (/^\/(?!\/)/.test(value)) return value;
  return fallback;
}

export async function claimUsername(formData: FormData) {
  const username = ((formData.get("username") as string) ?? "").toLowerCase().trim();
  const next = sanitiseNext(formData.get("next") as string | null);

  if (!/^[a-z0-9_]{3,30}$/.test(username)) {
    return { error: "Username must be 3–30 characters: letters, numbers, underscores only." };
  }

  // Reject reserved/offensive usernames
  const RESERVED = ["admin", "manifest", "support", "help", "api", "www", "static", "explore", "create", "read", "editor"];
  if (RESERVED.includes(username)) {
    return { error: "That username is reserved. Please choose another." };
  }

  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  // Skip availability pre-check — just attempt the update and catch the
  // unique-constraint violation (Postgres error code 23505). This eliminates
  // the TOCTOU race between checking and updating.
  const { error } = await supabase
    .from("profiles")
    .update({ username })
    .eq("id", user.id);

  if (error) {
    // Unique violation
    if (error.code === "23505") {
      return { error: "That username is already taken." };
    }
    return { error: error.message };
  }

  // Always route through interest picker (step 2 of 3).
  // Pass the original next param forward so step 3 can complete the redirect.
  // E4: use startsWith to also match /explore/, /explore?… etc.
  const isDefaultDestination = next === "/explore" || next.startsWith("/explore/") || next.startsWith("/explore?");
  const interestsPath = isDefaultDestination
    ? "/onboarding/interests"
    : `/onboarding/interests?next=${encodeURIComponent(next)}`;
  redirect(interestsPath);
}

// Valid interest slugs — kept in sync with the InterestsPicker component
const VALID_INTERESTS = new Set([
  "essays", "fiction", "poetry", "novel",
  "letters", "criticism", "travel", "notes",
]);

export async function saveInterests(formData: FormData) {
  const raw  = formData.get("interests") as string | null;
  const next = sanitiseNext(formData.get("next") as string | null);

  // E2: reject oversized payloads before JSON.parse (max valid payload is ~80 chars)
  const MAX_RAW_LENGTH = 512;

  // Parse the JSON array sent by the client
  let interests: string[] = [];
  try {
    if (!raw || raw.length > MAX_RAW_LENGTH) throw new Error("oversized");
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed)) {
      interests = (parsed as unknown[])
        .filter((v): v is string => typeof v === "string" && VALID_INTERESTS.has(v));
    }
  } catch {
    // Malformed or oversized — treat as empty (interests are optional, never block progression)
  }

  const supabase = await createServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  await supabase
    .from("profiles")
    .update({ interests })
    .eq("id", user.id);
  // Ignore update errors — interests are optional, don't block the user

  redirect(next);
}

export async function updateProfileData(opts: { displayName: string; bio: string }) {
  return updateProfileFields(opts.displayName, opts.bio);
}

export async function updateProfile(formData: FormData) {
  const displayName = ((formData.get("display_name") as string) ?? "").trim();
  const bio = ((formData.get("bio") as string) ?? "").trim();

  if (!displayName) {
    return { error: "Display name cannot be empty." };
  }
  if (displayName.length > 60) {
    return { error: "Display name must be 60 characters or fewer." };
  }
  if (bio.length > 300) {
    return { error: "Bio must be 300 characters or fewer." };
  }

  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  return updateProfileFields(displayName, bio);
}

// ── Avatar upload ──────────────────────────────────────────────────────────────

export async function uploadAvatar(
  formData: FormData
): Promise<{ url: string } | { error: string }> {
  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Unauthenticated" };

  const file = formData.get("file") as File | null;
  if (!file) return { error: "No file provided." };

  const validated = await validateImageFile(file, 5 * 1024 * 1024);
  if (!validated.ok) return { error: validated.error };

  const path = `${user.id}/avatar.${validated.ext}`;

  // Upsert so re-uploads cleanly overwrite (same path → same CDN key).
  // Uses the dedicated "avatars" bucket (public-read, separately scoped).
  const { error: uploadErr } = await supabase.storage
    .from("avatars")
    .upload(path, file, { contentType: validated.mime, upsert: true });

  if (uploadErr) return { error: uploadErr.message };

  const { data: urlData } = supabase.storage
    .from("avatars")
    .getPublicUrl(path);

  // Bust the CDN cache by appending an updated-at timestamp query param
  const publicUrl = `${urlData.publicUrl}?t=${Date.now()}`;

  const { error: updateErr } = await supabase
    .from("profiles")
    .update({ avatar_url: publicUrl })
    .eq("id", user.id);

  if (updateErr) return { error: updateErr.message };

  revalidatePath("/settings/profile");
  revalidatePath(`/profile`);
  return { url: publicUrl };
}

// ── Follow / Unfollow ──────────────────────────────────────────────────────────

export async function toggleFollow(
  targetProfileId: string,
  targetUsername:  string
): Promise<{ following: boolean } | { error: string }> {
  const supabase = await createServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Not authenticated." };
  if (user.id === targetProfileId) return { error: "Cannot follow yourself." };

  // Check current follow state
  const { data: existing } = await supabase
    .from("follows")
    .select("follower_id")
    .eq("follower_id", user.id)
    .eq("following_id", targetProfileId)
    .maybeSingle();

  if (existing) {
    // Unfollow
    const { error } = await supabase
      .from("follows")
      .delete()
      .eq("follower_id", user.id)
      .eq("following_id", targetProfileId);
    if (error) return { error: error.message };
    revalidatePath(`/profile/${targetUsername}`);
    return { following: false };
  } else {
    // Follow
    const { error } = await supabase
      .from("follows")
      .insert({ follower_id: user.id, following_id: targetProfileId });
    if (error) return { error: error.message };
    revalidatePath(`/profile/${targetUsername}`);
    return { following: true };
  }
}

// ── Profile fields ─────────────────────────────────────────────────────────────

async function updateProfileFields(displayName: string, bio: string) {
  if (!displayName) return { error: "Display name cannot be empty." };
  if (displayName.length > 60) return { error: "Display name must be 60 characters or fewer." };
  if (bio.length > 300) return { error: "Bio must be 300 characters or fewer." };

  const supabase = await createServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { error } = await supabase
    .from("profiles")
    .update({ display_name: displayName, bio: bio || null })
    .eq("id", user.id);

  if (error) return { error: error.message };
  return { success: true };
}
