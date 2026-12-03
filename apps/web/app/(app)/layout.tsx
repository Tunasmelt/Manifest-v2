import { redirect } from "next/navigation";
import { onboardingPath } from "@/lib/auth-navigation";
import { currentAccount, getAccountProfile } from "@/lib/server/firebase";
import { AppNav } from "@/components/nav/AppNav";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const account = await currentAccount();
  let navProfile: Parameters<typeof AppNav>[0]["profile"] | null = null;

  if (account && !process.env.MANIFEST_NEON_EDITOR_URL) {
    const profile = await getAccountProfile(account.uid);
    if (!profile || profile.username.startsWith("user_")) redirect(onboardingPath("username"));
    if (profile.interests == null) redirect(onboardingPath("interests"));
    navProfile = {
      username: profile.username,
      display_name: profile.displayName,
      avatar_url: profile.avatarUrl ?? null,
    };
  }

  return (
    <div style={{ minHeight: "100vh", background: "#14110F" }}>
      {navProfile && <AppNav profile={navProfile} />}
      <main style={{ color: "#F2EDE3" }}>{children}</main>
    </div>
  );
}
