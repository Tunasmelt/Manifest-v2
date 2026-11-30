"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { sessionCookieName } from "@/lib/server/firebase";
import { createServerClient } from "@/lib/supabase/server";

export async function signOut() {
  const store = await cookies();
  store.delete(sessionCookieName);
  const legacy = store.getAll().some(({ name }) => name.startsWith("sb-") && name.includes("-auth-token"));
  if (legacy && process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    const supabase = await createServerClient();
    await supabase.auth.signOut();
  }
  redirect("/");
}
