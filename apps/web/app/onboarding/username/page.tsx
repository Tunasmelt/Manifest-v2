import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getUser, createServerClient } from "@/lib/supabase/server";
import { UsernameForm }       from "@/components/auth/UsernameForm";
import { OnboardingProgress } from "@/components/auth/OnboardingProgress";

export const metadata: Metadata = { title: "Choose your username" };

type Props = { searchParams: Promise<{ next?: string }> };

export default async function OnboardingUsernamePage({ searchParams }: Props) {
  const user = await getUser();
  if (!user) redirect("/login");

  const supabase = await createServerClient();
  const { data: profile } = await supabase
    .from("profiles")
    .select("username, interests")
    .eq("id", user.id)
    .single();

  // Already claimed a username — check whether they still need step 2
  if (profile && !profile.username.startsWith("user_")) {
    const { next } = await searchParams;
    const destination = next && /^\/(?!\/)/.test(next) ? next : "/explore";

    // B6: forward to interests step if they've never seen it (interests is null)
    if (profile.interests === null) {
      const interestsPath = destination !== "/explore"
        ? `/onboarding/interests?next=${encodeURIComponent(destination)}`
        : "/onboarding/interests";
      redirect(interestsPath);
    }

    redirect(destination);
  }

  const { next } = await searchParams;

  return (
    <div className="min-h-screen bg-ink flex flex-col items-center justify-center px-6 py-12">
      <div className="w-full max-w-sm">
        <div className="mb-8">
          {/* Brand mark */}
          <p
            style={{
              fontFamily:    "var(--font-mono)",
              fontSize:      10,
              letterSpacing: "0.18em",
              textTransform: "uppercase",
              color:         "#D4A24C",
              marginBottom:  24,
            }}
          >
            Manifest
          </p>

          <OnboardingProgress step={1} />

          <h1 className="text-2xl font-medium text-paper">Choose a username</h1>
          <p className="mt-1.5 text-sm text-paper-muted">
            This is your public handle on Manifest. Can&apos;t be changed later.
          </p>
        </div>
        <UsernameForm next={next} />
      </div>
    </div>
  );
}
