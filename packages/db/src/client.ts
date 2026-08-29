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
