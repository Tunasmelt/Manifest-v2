import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { currentAccount, profileForAccount } from "@/lib/server/auth";
import { onboardingPath, sanitiseNext } from "@/lib/auth-navigation";
import { UsernameForm }       from "@/components/auth/UsernameForm";
import { OnboardingProgress } from "@/components/auth/OnboardingProgress";

export const metadata: Metadata = { title: "Choose your username" };

type Props = { searchParams: Promise<{ next?: string }> };

export default async function OnboardingUsernamePage({ searchParams }: Props) {
  const { next } = await searchParams;
  const user = await currentAccount();
  if (!user) redirect("/login");

  // The first GET /v1/me creates the profile with a temporary username.
  let profile: Awaited<ReturnType<typeof profileForAccount>> = null;
  let profileFailed = false;
  try {
    profile = await profileForAccount(user);
  } catch {
    profileFailed = true;
  }
  if (!profile) {
    return (
      <div className="min-h-screen bg-ink flex flex-col items-center justify-center gap-4">
        <p className="text-paper">{profileFailed ? "Your profile could not be loaded. Please try again." : "Your profile is being prepared."}</p>
        <a className="text-gold underline" href={onboardingPath("username", next)}>{profileFailed ? "Try again" : "Check again"}</a>
      </div>
    );
  }

  if (!profile.username.startsWith("user_")) {
    if (profile.interests == null) redirect(onboardingPath("interests", next));
    redirect(sanitiseNext(next));
  }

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
