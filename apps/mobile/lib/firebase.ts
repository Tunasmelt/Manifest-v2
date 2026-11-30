import AsyncStorage from "@react-native-async-storage/async-storage";
import { initializeApp } from "firebase/app";
import * as authSdk from "firebase/auth";
import { connectFirestoreEmulator, getFirestore, type Firestore } from "firebase/firestore";
import { Platform } from "react-native";

let services: { auth: authSdk.Auth; db: Firestore } | undefined;

export function mobileFirebase() {
  if (services) return services;
  const apiKey = process.env.EXPO_PUBLIC_FIREBASE_API_KEY;
  const projectId = process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID;
  const authDomain = process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN;
  if (!apiKey || !projectId) throw new Error("Firebase mobile configuration is missing.");
  const config = { apiKey, projectId, ...(authDomain && { authDomain }) };
  const authEmulator = process.env.EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR_URL;
  const firestoreEmulator = process.env.EXPO_PUBLIC_FIRESTORE_EMULATOR_HOST;
  if ((authEmulator || firestoreEmulator) && !config.projectId.startsWith("demo-")) {
    throw new Error("Firebase emulators require a demo project.");
  }
  const endpoint = firestoreEmulator ? new URL("http://" + firestoreEmulator) : null;
  if (endpoint && !endpoint.port) throw new Error("Firestore emulator requires a port.");

  const app = initializeApp(config, "manifest-mobile");
  // Metro loads Firebase Auth's React Native export. Firebase's public typings are web-first.
  const { getReactNativePersistence } = authSdk as typeof authSdk & {
    getReactNativePersistence: (storage: typeof AsyncStorage) => authSdk.Persistence;
  };
  const auth = authSdk.initializeAuth(app, {
    persistence: Platform.OS === "web"
      ? authSdk.browserLocalPersistence
      : getReactNativePersistence(AsyncStorage),
  });
  if (authEmulator) authSdk.connectAuthEmulator(auth, authEmulator, { disableWarnings: true });
  const db = getFirestore(app);
  if (endpoint) connectFirestoreEmulator(db, endpoint.hostname, Number(endpoint.port));
  return services = { auth, db };
}

export function authFailureMessage(error: unknown, fallback: string) {
  const code = (error as { code?: string } | null)?.code;
  if (code === "auth/invalid-credential") return "The email or password is incorrect.";
  if (code === "auth/email-already-in-use") return "An account with that email already exists.";
  if (code === "auth/network-request-failed") return "Check your connection and try again.";
  return fallback;
}
