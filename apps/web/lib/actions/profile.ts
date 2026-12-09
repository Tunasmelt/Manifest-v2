"use server";

// FEAT-004 onboarding actions on Neon Auth and the profile API (ADR-008). Imports no Firebase module.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { onboardingPath, sanitiseNext } from "@/lib/auth-navigation";
import { currentAccount, updateProfile } from "@/lib/server/auth";
import { webNeonDiscover } from "@/lib/server/neon-editor";
import { DbError } from "../../../../packages/db/src/errors";

export async function claimUsername(formData: FormData) {
  const username = String(formData.get("username") ?? "").trim().toLowerCase();
  const next = sanitiseNext(String(formData.get("next") ?? ""));
  if (!/^[a-z0-9_]{3,30}$/.test(username) || username.startsWith("user_")) {
    return { error: "Choose an available username with 3–30 letters, numbers, or underscores." };
  }

  const account = await currentAccount();
  if (!account) redirect("/login");

  let result;
  try {
    result = await updateProfile(account, "/v1/me/username", { username });
  } catch {
    return { error: "The username could not be saved. Please try again." };
  }
  if (!result.ok) {
    if (result.status === 401) redirect("/login");
    if (result.status === 409) return { error: "That username is taken, or this profile already has one." };
    if (result.status === 400) return { error: "That username is not allowed. Choose another." };
    return { error: "The username could not be saved. Please try again." };
  }
  redirect(onboardingPath("interests", next));
}

const validInterests = new Set(["essays", "fiction", "poetry", "novel", "letters", "criticism", "travel", "notes"]);

export async function saveInterests(formData: FormData) {
  const raw = formData.get("interests");
  const next = sanitiseNext(String(formData.get("next") ?? ""));
  let interests: unknown;
  try {
    if (typeof raw !== "string" || raw.length > 512) throw new Error("Choose valid interests.");
    interests = JSON.parse(raw);
  } catch {
    throw new Error("Choose valid interests.");
  }
  if (!Array.isArray(interests) || !interests.every((value) => validInterests.has(value))) {
    throw new Error("Choose valid interests.");
  }

  const account = await currentAccount();
  if (!account) redirect("/login");
  let result;
  try {
    result = await updateProfile(account, "/v1/me/interests", { interests: [...new Set(interests)] });
  } catch {
    throw new Error("Your interests could not be saved. Please try again.");
  }
  if (!result.ok) {
    if (result.status === 401) redirect("/login");
    throw new Error("Your interests could not be saved. Please try again.");
  }
  redirect(next);
}

// Settings still lived on Firestore profiles keyed by Firebase users; the
// profile API has no endpoint for them yet, so they answer with an error instead.
const unavailable = "This is not available yet on the new profile service.";

export async function updateProfileData(_opts: { displayName: string; bio: string }): Promise<{ success: true } | { error: string }> {
  return { error: unavailable };
}

// FEAT-006: forwards the avatar bytes to the profile API's PUT /v1/me/avatar with the session's access token.
export async function uploadAvatar(formData: FormData): Promise<{ url: string } | { error: string }> {
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose an image." };
  if (file.size > 10 * 1024 * 1024) return { error: "Image must be 10 MB or smaller." };
  const account = await currentAccount();
  if (!account) return { error: "Sign in to change your avatar." };
  const base = process.env.MANIFEST_API_URL;
  if (!base) return { error: "Avatar storage is unavailable." };

  let response: Response;
  try {
    response = await fetch(new URL("/v1/me/avatar", base), {
      method: "PUT",
      headers: { authorization: `Bearer ${account.token}`, "content-type": "application/octet-stream" },
      body: await file.arrayBuffer(),
      cache: "no-store",
    });
  } catch {
    return { error: "Couldn't reach the profile service." };
  }
  const payload = await response.json().catch(() => null) as { data?: { avatarUrl?: unknown } } | null;
  const url = payload?.data?.avatarUrl;
  if (response.ok && typeof url === "string") return { url };
  if (response.status === 400) return { error: "Upload a JPEG, PNG, GIF or WebP image of 10 MB or less." };
  return { error: "Couldn't upload the avatar." };
}

// FEAT-010: follows run on the Neon editor through POST /editor/discover.
export async function toggleFollow(
  targetProfileId: string,
  targetUsername: string,
  following: boolean,
): Promise<{ following: boolean; followerCount?: number } | { error: string }> {
  const account = await currentAccount().catch(() => null);
  if (!account) return { error: "Sign in to follow writers." };
  try {
    const result = await webNeonDiscover({ kind: "follow", targetUid: targetProfileId, following });
    revalidatePath(`/profile/${encodeURIComponent(targetUsername)}`);
    return { following: result.following, followerCount: result.followerCount };
  } catch (error) {
    if (error instanceof DbError && error.kind === "invalid") return { error: "You cannot follow yourself." };
    if (error instanceof DbError && error.kind === "not-found") return { error: "This writer was not found." };
    return { error: "Couldn't update the follow. Please try again." };
  }
}
