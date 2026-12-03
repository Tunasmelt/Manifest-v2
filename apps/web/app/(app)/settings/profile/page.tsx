import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SettingsShell } from "@/components/settings/SettingsShell";

import { currentAccount, getAccountProfile } from "@/lib/server/firebase";

export const metadata: Metadata = { title: "Settings · Manifest" };

export default async function SettingsProfilePage() {
  const account = await currentAccount();
  if (!account) redirect("/login");
  const profile = await getAccountProfile(account.uid);
  if (!profile) redirect("/onboarding/username");
  return <SettingsShell section="profile" profile={{
    username: profile.username,
    display_name: profile.displayName,
    avatar_url: profile.avatarUrl ?? null,
    bio: profile.bio ?? null,
  }} />;
}
