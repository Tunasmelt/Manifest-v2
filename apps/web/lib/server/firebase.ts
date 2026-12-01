import { getApp, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { cookies } from "next/headers";
import type { Profile } from "@manifest/types";

export const sessionCookieName = "__session";
export const sessionMaxAge = 5 * 24 * 60 * 60;

export function firebaseAdminApp() {
  const projectId = process.env.FIREBASE_PROJECT_ID ?? process.env.GCLOUD_PROJECT ??
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  if (!projectId) throw new Error("Firebase project ID is missing.");

  for (const host of [process.env.FIREBASE_AUTH_EMULATOR_HOST, process.env.FIRESTORE_EMULATOR_HOST, process.env.FIREBASE_STORAGE_EMULATOR_HOST]) {
    if (host && (!projectId.startsWith("demo-") || !/^(localhost|127\.0\.0\.1|\[::1\]):\d+$/.test(host))) {
      throw new Error("Firebase emulators require a demo project and loopback endpoints.");
    }
  }

  const name = "manifest-web-" + projectId;
  return getApps().some((app) => app.name === name) ? getApp(name) : initializeApp({ projectId }, name);
}

export function firebaseAuth() {
  return getAuth(firebaseAdminApp());
}

export function firebaseDb() {
  return getFirestore(firebaseAdminApp());
}

export function firebaseBucket() {
  const app = firebaseAdminApp();
  const projectId = app.options.projectId;
  const emulated = Boolean(process.env.FIREBASE_STORAGE_EMULATOR_HOST);
  const bucket = process.env.FIREBASE_STORAGE_BUCKET ?? process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET
    ?? (emulated && projectId ? projectId + ".appspot.com" : undefined);
  return bucket ? getStorage(app).bucket(bucket) : undefined;
}

export async function accountForSession(session?: string) {
  if (!session) return null;
  const auth = firebaseAuth();
  try {
    return await auth.verifySessionCookie(session, true);
  } catch (error) {
    const code = (error as { code?: string } | null)?.code;
    if (code?.startsWith("auth/")) return null;
    throw error;
  }
}

export async function currentAccount() {
  return accountForSession((await cookies()).get(sessionCookieName)?.value);
}

export async function getAccountProfile(uid: string): Promise<Profile | null> {
  const profile = await firebaseDb().collection("users").doc(uid).get();
  if (!profile.exists) return null;
  const { ProfileSchema } = await import("@manifest/types");
  return ProfileSchema.parse(profile.data());
}
