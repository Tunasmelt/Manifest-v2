"use server";

import { redirect } from "next/navigation";
import { auth } from "@/lib/auth/server";

export async function signOut() {
  const result = await auth.signOut();
  if (result.error) throw new Error("Could not sign out. Please try again.");
  redirect("/");
}
