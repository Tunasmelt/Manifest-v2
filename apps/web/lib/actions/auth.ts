"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { sessionCookieName } from "@/lib/server/firebase";

export async function signOut() {
  const store = await cookies();
  store.delete(sessionCookieName);
  redirect("/");
}
