"use server";

// FEAT-004 onboarding actions on Neon Auth and the profile API (ADR-008). Imports no Firebase module.
import { redirect } from "next/navigation";
import { onboardingPath, sanitiseNext } from "@/lib/auth-navigation";
import { currentAccount, updateProfile } from "@/lib/server/auth";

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

// Settings and follows still lived on Firestore profiles keyed by Firebase users; the
// profile API has no endpoint for them yet, so they answer with an error instead.
const unavailable = "This is not available yet on the new profile service.";

export async function updateProfileData(_opts: { displayName: string; bio: string }): Promise<{ success: true } | { error: string }> {
  return { error: unavailable };
}

export async function uploadAvatar(_formData: FormData): Promise<{ url: string } | { error: string }> {
  return { error: unavailable };
}

export async function toggleFollow(
  _targetProfileId: string,
  _targetUsername: string,
  _following: boolean,
): Promise<{ following: boolean; followerCount?: number } | { error: string }> {
  return { error: unavailable };
}
