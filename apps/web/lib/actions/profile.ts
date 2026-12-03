"use server";

import { setFollow } from "../../../../functions/src/follows";
import { isClaimableUsername } from "@manifest/db/profiles";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { onboardingPath, sanitiseNext } from "@/lib/auth-navigation";
import { currentAccount, firebaseBucket, firebaseDb } from "@/lib/server/firebase";
import { FieldValue } from "firebase-admin/firestore";
import { uploadAvatar as storeAvatar } from "../../../../functions/src/avatars";
import { MAX_AVATAR_BYTES } from "../../../../functions/src/uploads";
import { DbError } from "../../../../packages/db/src/errors";

export async function claimUsername(formData: FormData) {
  const username = String(formData.get("username") ?? "").trim().toLowerCase();
  const next = sanitiseNext(String(formData.get("next") ?? ""));
  if (!isClaimableUsername(username)) return { error: "Choose an available username with 3–30 letters, numbers, or underscores." };

  const account = await currentAccount();
  if (!account) redirect("/login");

  const db = firebaseDb();
  const profile = db.collection("users").doc(account.uid);
  const target = db.collection("usernames").doc(username);

  const result = await db.runTransaction(async (transaction) => {
    const current = await transaction.get(profile);
    if (!current.exists) return { error: "Your profile is still being prepared. Try again shortly." };
    const previous = current.get("username");
    if (previous === username) return null;
    if (typeof previous !== "string" || !previous.startsWith("user_")) {
      return { error: "This profile already has a username." };
    }
    const oldReservation = db.collection("usernames").doc(previous);
    const [existing, old] = await Promise.all([transaction.get(target), transaction.get(oldReservation)]);
    if (existing.exists) return { error: "That username is already taken." };

    transaction.create(target, { uid: account.uid });
    transaction.update(profile, { username });
    if (old.exists && old.get("uid") === account.uid) transaction.delete(oldReservation);
    return null;
  }).catch(() => ({ error: "The username could not be saved. Please try again." }));

  if (result) return result;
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
  try {
    await firebaseDb().collection("users").doc(account.uid).update({ interests: [...new Set(interests)] });
  } catch {
    throw new Error("Your interests could not be saved. Please try again.");
  }
  redirect(next);
}


export async function updateProfileData(opts: { displayName: string; bio: string }) {
  return updateProfileFields(opts.displayName.trim(), opts.bio.trim());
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



  return updateProfileFields(displayName, bio);
}

// ── Avatar upload ──────────────────────────────────────────────────────────────

export async function uploadAvatar(
  formData: FormData
): Promise<{ url: string } | { error: string }> {
  const account = await currentAccount();
  if (!account) return { error: "Unauthenticated" };
  const file = formData.get("file");
  if (!(file instanceof File)) return { error: "No file provided." };
  if (file.size > MAX_AVATAR_BYTES) return { error: "Avatar must be 5 MB or smaller." };
  try {
    const bucket = firebaseBucket();
    if (!bucket) return { error: "Image storage is unavailable." };
    const result = await storeAvatar(firebaseDb(), bucket, account.uid, new Uint8Array(await file.arrayBuffer()));
    revalidatePath("/settings/profile");
    revalidatePath("/profile");
    return result;
  } catch (error) {
    const failure = DbError.from(error);
    return { error: failure.kind === "unknown" ? "Couldn't upload the avatar." : failure.message };
  }
}

// ── Follow / Unfollow ──────────────────────────────────────────────────────────

export async function toggleFollow(
  targetProfileId: string,
  targetUsername: string,
  following: boolean,
): Promise<{ following: boolean; followerCount?: number } | { error: string }> {
  const account = await currentAccount();
  if (!account) return { error: "Not authenticated." };
  try {
    const result = await setFollow(firebaseDb(), account.uid, targetProfileId, following);
    revalidatePath("/profile/" + encodeURIComponent(targetUsername));
    return result;
  } catch (error) {
    return { error: error instanceof DbError ? error.message : "Unable to update the follow." };
  }
}

// ── Profile fields ─────────────────────────────────────────────────────────────

async function updateProfileFields(displayName: string, bio: string) {
  if (!displayName) return { error: "Display name cannot be empty." };
  if (displayName.length > 60) return { error: "Display name must be 60 characters or fewer." };

  const account = await currentAccount();
  if (!account) redirect("/login");
  if (bio.length > 280) return { error: "Bio must be 280 characters or fewer." };
  try {
    await firebaseDb().collection("users").doc(account.uid).update({
      displayName,
      bio: bio || FieldValue.delete(),
    });
    revalidatePath("/settings/profile");
    return { success: true };
  } catch {
    return { error: "Couldn't save your profile." };
  }
}
