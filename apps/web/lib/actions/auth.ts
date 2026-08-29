"use server";

import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { createServerClient } from "@/lib/supabase/server";

// Guard against open-redirect: only allow relative paths starting with a single /
function sanitiseNext(value: string | null | undefined, fallback = "/explore"): string {
  if (!value) return fallback;
  if (/^\/(?!\/)/.test(value)) return value;
  return fallback;
}

// Derive app origin at runtime from the incoming request headers.
// Avoids depending on an env var that is often missing in dev.
async function getOrigin(): Promise<string> {
  const hdrs = await headers();
  const host = hdrs.get("host") ?? "localhost:3000";
  const proto = hdrs.get("x-forwarded-proto") ?? "http";
  return `${proto}://${host}`;
}

// ─── Sign up ──────────────────────────────────────────────────────────────

export async function signUp(formData: FormData) {
  const email = ((formData.get("email") as string) ?? "").trim().toLowerCase();
  const password = (formData.get("password") as string) ?? "";
  const next = sanitiseNext(formData.get("next") as string | null, "/onboarding/username");

  // Server-side validation (client forms also validate, but actions are callable directly)
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { error: "Please enter a valid email address." };
  }
  if (password.length < 8) {
    return { error: "Password must be at least 8 characters." };
  }

  const supabase = await createServerClient();
  const { data, error } = await supabase.auth.signUp({ email, password });

  if (error) return { error: error.message };

  // If Supabase email confirmation is enabled, the user isn't logged in yet.
  // `data.session` will be null and `data.user.identities` will be empty for
  // an already-registered address. Detect and surface both cases.
  if (!data.session) {
    // Account already exists but not confirmed (or confirmation is pending)
    if (data.user && (data.user.identities?.length ?? 0) === 0) {
      return { error: "An account with this email already exists." };
    }
    // New account created — email confirmation required before login
    return { confirmEmail: true };
  }

  redirect(next);
}

// ─── Sign in ──────────────────────────────────────────────────────────────

export async function signIn(formData: FormData) {
  const email = ((formData.get("email") as string) ?? "").trim().toLowerCase();
  const password = (formData.get("password") as string) ?? "";
  const next = sanitiseNext(formData.get("next") as string | null);

  if (!email || !password) {
    return { error: "Email and password are required." };
  }

  const supabase = await createServerClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });

  if (error) return { error: error.message };

  // Check if onboarding is still needed
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("username")
      .eq("id", user.id)
      .single();

    if (!profile || profile.username.startsWith("user_")) {
      // Carry next destination through onboarding
      const dest = next !== "/explore" ? `?next=${encodeURIComponent(next)}` : "";
      redirect(`/onboarding/username${dest}`);
    }
  }

  redirect(next);
}

// ─── Sign out ─────────────────────────────────────────────────────────────

export async function signOut() {
  const supabase = await createServerClient();
  await supabase.auth.signOut();
  redirect("/");
}

// ─── Password reset ───────────────────────────────────────────────────────

export async function resetPassword(formData: FormData) {
  const email = ((formData.get("email") as string) ?? "").trim().toLowerCase();

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { error: "Please enter a valid email address." };
  }

  const supabase = await createServerClient();
  const origin = await getOrigin();

  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${origin}/auth/callback?next=/account/reset-password`,
  });

  // Always return success to prevent email enumeration
  if (error) console.error("[resetPassword]", error.message);

  return { success: true };
}

// ─── Google OAuth ─────────────────────────────────────────────────────────

export async function signInWithGoogle(next?: string) {
  const safeNext = sanitiseNext(next);
  const supabase = await createServerClient();
  const origin = await getOrigin();

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      // Pass next through the OAuth state via the callback URL so it survives
      // the round-trip through Google's auth server.
      redirectTo: `${origin}/auth/callback?next=${encodeURIComponent(safeNext)}`,
    },
  });

  if (error) return { error: error.message };
  if (data.url) redirect(data.url);
}
