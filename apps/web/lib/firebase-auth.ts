"use client";

import { initializeApp } from "firebase/app";
import {
  browserPopupRedirectResolver, connectAuthEmulator, createUserWithEmailAndPassword, GoogleAuthProvider,
  inMemoryPersistence, initializeAuth, sendPasswordResetEmail, signInWithEmailAndPassword,
  signInWithPopup, signOut, type Auth, type UserCredential,
} from "firebase/auth";
import { onboardingPath } from "./auth-navigation";

let browserAuth: Auth | undefined;
function authInstance(): Auth {
  if (browserAuth) return browserAuth;
  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
  const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  const authDomain = process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN;
  if (!apiKey || !projectId || !authDomain) throw new Error("Firebase web configuration is missing.");
  const auth = initializeAuth(initializeApp({ apiKey, projectId, authDomain }, "manifest-browser"), {
    persistence: inMemoryPersistence,
    popupRedirectResolver: browserPopupRedirectResolver,
  });
  const emulator = process.env.NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL;
  if (emulator) {
    if (!projectId.startsWith("demo-")) throw new Error("Auth emulator requires a demo project.");
    connectAuthEmulator(auth, emulator, { disableWarnings: true });
  }
  browserAuth = auth;
  return auth;
}

async function authenticate(
  signIn: (auth: Auth) => Promise<UserCredential>,
  next?: string | null,
): Promise<{ error?: string; status?: "cancelled" }> {
  try {
    const auth = authInstance();
    const { user } = await signIn(auth);
    try {
      const response = await fetch("/api/auth/session", {
        method: "POST",
        headers: { authorization: "Bearer " + await user.getIdToken() },
      });
      if (!response.ok) return { error: "The web session could not be started. Please try again." };
    } finally {
      await signOut(auth);
    }
    window.location.assign(onboardingPath("username", next));
    return {};
  } catch (error) {
    const code = (error as { code?: string } | null)?.code;
    if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") return { status: "cancelled" };
    if (code === "auth/invalid-credential") return { error: "The email or password is incorrect." };
    if (code === "auth/email-already-in-use") return { error: "An account with that email already exists." };
    if (code === "auth/weak-password") return { error: "Choose a stronger password." };
    return { error: "Sign-in failed. Please try again." };
  }
}

export function signIn(form: FormData) {
  return authenticate(
    (auth) => signInWithEmailAndPassword(auth, String(form.get("email") ?? "").trim(), String(form.get("password") ?? "")),
    String(form.get("next") ?? ""),
  );
}

export function signUp(form: FormData): Promise<{ error?: string; confirmEmail?: boolean }> {
  return authenticate(
    (auth) => createUserWithEmailAndPassword(auth, String(form.get("email") ?? "").trim(), String(form.get("password") ?? "")),
    String(form.get("next") ?? ""),
  );
}

export function signInWithGoogle(next?: string) {
  return authenticate((auth) => signInWithPopup(auth, new GoogleAuthProvider()), next);
}

export async function resetPassword(form: FormData): Promise<{ error?: string; status?: "reset-requested" }> {
  try {
    await sendPasswordResetEmail(authInstance(), String(form.get("email") ?? "").trim());
    return { status: "reset-requested" };
  } catch (error) {
    if ((error as { code?: string } | null)?.code === "auth/user-not-found") return { status: "reset-requested" };
    return { error: "The password reset could not be requested. Please try again." };
  }
}
