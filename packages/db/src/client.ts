// FEAT-002 interfaces for the red acceptance run.
import type { FirebaseOptions, FirebaseServerAppSettings } from "firebase/app";
import type { DocumentData, DocumentReference, Firestore } from "firebase/firestore";

import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./types";

export function createBrowserClient() {
  const url = process.env["NEXT_PUBLIC_SUPABASE_URL"] ?? process.env["EXPO_PUBLIC_SUPABASE_URL"];
  const key = process.env["NEXT_PUBLIC_SUPABASE_ANON_KEY"] ?? process.env["EXPO_PUBLIC_SUPABASE_ANON_KEY"];

  if (!url || !key) throw new Error("Missing Supabase env vars");

  return createSupabaseClient<Database>(url, key);
}

export function createServerClient(serviceRoleKey: string) {
  const url = process.env["NEXT_PUBLIC_SUPABASE_URL"];
  if (!url) throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL");

  return createSupabaseClient<Database>(url, serviceRoleKey, {
    auth: { persistSession: false },
  });
}

export interface FirebaseClientOptions {
  config: FirebaseOptions;
  emulator?: { host: string; port: number };
  name?: string;
}

export interface RecordSchema<T> {
  safeParse(input: unknown):
    | { success: true; data: T }
    | { success: false; error: { message: string } };
}

export function createFirebaseBrowserClient(_options: FirebaseClientOptions): Firestore {
  throw new Error("FEAT-002 browser client stub");
}

export function createFirebaseServerClient(
  _options: FirebaseClientOptions,
  _settings?: FirebaseServerAppSettings,
): Firestore {
  throw new Error("FEAT-002 server client stub");
}

export function createFirebaseMobileClient(_options: FirebaseClientOptions): Firestore {
  throw new Error("FEAT-002 mobile client stub");
}

export async function readRecord<T>(
  _ref: DocumentReference,
  _schema: RecordSchema<T>,
): Promise<T> {
  throw new Error("FEAT-002 read stub");
}

export async function writeRecord<T extends DocumentData>(
  _ref: DocumentReference,
  _schema: RecordSchema<T>,
  _input: unknown,
): Promise<void> {
  throw new Error("FEAT-002 write stub");
}