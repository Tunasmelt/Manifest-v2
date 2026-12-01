import {
  initializeApp,
  initializeServerApp,
  type FirebaseApp,
  type FirebaseOptions,
  type FirebaseServerAppSettings,
} from "firebase/app";
import {
  connectFirestoreEmulator,
  getDocFromServer,
  getFirestore,
  setDoc,
  type DocumentData,
  type DocumentReference,
  type Firestore,
} from "firebase/firestore";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { DbError } from "./errors";
import { retryNetwork } from "./retry";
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

const configuredEndpoints = new WeakMap<Firestore, string | undefined>();

function connectFirestore(app: FirebaseApp, emulator: FirebaseClientOptions["emulator"]): Firestore {
  const firestore = getFirestore(app);
  const endpoint = emulator && JSON.stringify([emulator.host, emulator.port]);

  if (configuredEndpoints.has(firestore)) {
    if (configuredEndpoints.get(firestore) !== endpoint) {
      throw new DbError("The Firebase app is already configured for another Firestore endpoint.", "invalid");
    }
    return firestore;
  }

  if (emulator) connectFirestoreEmulator(firestore, emulator.host, emulator.port);
  configuredEndpoints.set(firestore, endpoint);
  return firestore;
}

export function createFirebaseBrowserClient({ config, emulator, name }: FirebaseClientOptions): Firestore {
  return connectFirestore(initializeApp(config, name), emulator);
}

export function createFirebaseServerClient(
  { config, emulator }: FirebaseClientOptions,
  settings?: FirebaseServerAppSettings,
): Firestore {
  return connectFirestore(initializeServerApp(config, settings), emulator);
}

export function createFirebaseMobileClient(options: FirebaseClientOptions): Firestore {
  return createFirebaseBrowserClient(options);
}

export function parseRecord<T>(schema: RecordSchema<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) throw new DbError(result.error.message, "invalid");
  return result.data;
}

export async function readRecord<T>(ref: DocumentReference, schema: RecordSchema<T>): Promise<T> {
  const record = await retryNetwork(() => getDocFromServer(ref));
  if (!record.exists()) throw new DbError(`Record at ${ref.path} was not found.`, "not-found");
  return parseRecord(schema, record.data());
}

export async function writeRecord<T extends DocumentData>(
  ref: DocumentReference,
  schema: RecordSchema<T>,
  input: unknown,
): Promise<void> {
  const data = parseRecord(schema, input);
  try {
    await setDoc(ref, data);
  } catch (error) {
    throw DbError.from(error);
  }
}
