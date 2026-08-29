import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getUser, createServerClient } from "@/lib/supabase/server";
import { SettingsShell } from "@/components/settings/SettingsShell";

export const metadata: Metadata = { title: "Settings · Manifest" };

export default async function SettingsProfilePage() {
  const user = await getUser();
  if (!user) redirect("/login");

  const supabase = await createServerClient();
  const { data: profile } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .single();

  if (!profile) redirect("/login");

  return <SettingsShell section="profile" profile={profile} />;
}
