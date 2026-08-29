import { redirect } from "next/navigation";
import { createServerClient, getUser } from "@/lib/supabase/server";
import { AppNav } from "@/components/nav/AppNav";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getUser();
  if (!user) redirect("/login");

  const supabase = await createServerClient();
  const { data: profile } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .single();

  if (!profile) redirect("/login");

  // Push incomplete onboarding
  if (profile.username.startsWith("user_")) {
    redirect("/onboarding/username");
  }

  return (
    // Dark ink background — all authenticated app screens sit on #14110F
    <div style={{ minHeight: "100vh", background: "#14110F" }}>
      <AppNav profile={profile} />
      <main style={{ color: "#F2EDE3" }}>{children}</main>
    </div>
  );
}
