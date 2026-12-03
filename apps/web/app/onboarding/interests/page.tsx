import type { Metadata } from "next";
import { redirect }      from "next/navigation";
import { currentAccount, getAccountProfile } from "@/lib/server/firebase";
import { onboardingPath, sanitiseNext } from "@/lib/auth-navigation";
import { InterestsPicker }    from "@/components/auth/InterestsPicker";
import { OnboardingProgress } from "@/components/auth/OnboardingProgress";

export const metadata: Metadata = { title: "What do you want to write?" };

type Props = { searchParams: Promise<{ next?: string }> };

export default async function OnboardingInterestsPage({ searchParams }: Props) {
  const { next } = await searchParams;
  const user = await currentAccount();
  if (!user) redirect("/login");

  const profile = await getAccountProfile(user.uid);
  if (!profile || profile.username.startsWith("user_")) redirect(onboardingPath("username", next));
  const destination = sanitiseNext(next);
  if (profile.interests != null) redirect(destination);

  return (
    <div className="min-h-screen bg-ink flex flex-col items-center justify-center px-6 py-12">
      <div className="w-full max-w-sm">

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

        <OnboardingProgress step={2} />

        <div style={{ marginBottom: 24 }}>
          <h1
            style={{
              fontFamily:    "var(--font-display)",
              fontStyle:     "italic",
              fontSize:      24,
              fontWeight:    500,
              color:         "#F2EDE3",
              marginBottom:  6,
              lineHeight:    1.2,
            }}
          >
            What do you want to write?
          </h1>
          <p
            style={{
              fontFamily: "var(--font-sans)",
              fontSize:   13,
              color:      "#8A8275",
              lineHeight: 1.5,
            }}
          >
            Select all that apply. This shapes your experience but you can always change it later.
          </p>
        </div>

        <InterestsPicker next={destination} />
      </div>
    </div>
  );
}
