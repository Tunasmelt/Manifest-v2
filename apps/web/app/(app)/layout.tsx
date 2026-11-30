import { redirect } from "next/navigation";
import { onboardingPath } from "@/lib/auth-navigation";
import { currentAccount, getAccountProfile } from "@/lib/server/firebase";
import { createServerClient, getUser } from "@/lib/supabase/server";
import { AppNav } from "@/components/nav/AppNav";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const account = await currentAccount();
  let navProfile: Parameters<typeof AppNav>[0]["profile"] | null = null;

  if (account) {
    const profile = await getAccountProfile(account.uid);
    if (!profile || profile.username.startsWith("user_")) redirect(onboardingPath("username"));
    if (profile.interests == null) redirect(onboardingPath("interests"));
    navProfile = {
      username: profile.username,
      display_name: profile.displayName,
      avatar_url: profile.avatarUrl ?? null,
    };
  } else if (process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    const user = await getUser();
    if (user) {
      const supabase = await createServerClient();
      const { data } = await supabase.from("profiles").select("username, display_name, avatar_url")
        .eq("id", user.id).maybeSingle();
      navProfile = data;
    }
  }

  return (
    <div style={{ minHeight: "100vh", background: "#14110F" }}>
      {navProfile && <AppNav profile={navProfile} />}
      <main style={{ color: "#F2EDE3" }}>{children}</main>
    </div>
  );
}
