import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../types";

type DB = SupabaseClient<Database>;

export async function getProfileByUsername(db: DB, username: string) {
  const { data, error } = await db
    .from("profiles")
    .select("*")
    .eq("username", username)
    .single();

  if (error) throw error;
  return data;
}

export async function getProfileById(db: DB, id: string) {
  const { data, error } = await db
    .from("profiles")
    .select("*")
    .eq("id", id)
    .single();

  if (error) throw error;
  return data;
}

export async function updateProfile(
  db: DB,
  id: string,
  updates: Database["public"]["Tables"]["profiles"]["Update"]
) {
  const { data, error } = await db
    .from("profiles")
    .update(updates)
    .eq("id", id)
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function isUsernameTaken(db: DB, username: string) {
  const { count } = await db
    .from("profiles")
    .select("id", { count: "exact", head: true })
    .eq("username", username);

  return (count ?? 0) > 0;
}
