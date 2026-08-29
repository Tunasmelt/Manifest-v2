import type { Metadata } from "next";
import { redirect }      from "next/navigation";
import { getUser, createServerClient } from "@/lib/supabase/server";
import { InterestsPicker }    from "@/components/auth/InterestsPicker";
import { OnboardingProgress } from "@/components/auth/OnboardingProgress";

export const metadata: Metadata = { title: "What do you want to write?" };

type Props = { searchParams: Promise<{ next?: string }> };

export default async function OnboardingInterestsPage({ searchParams }: Props) {
  const user = await getUser();
  if (!user) redirect("/login");

  const supabase = await createServerClient();
  const { data: profile } = await supabase
    .from("profiles")
    .select("username, interests")
    .eq("id", user.id)
    .single();

  // If they haven't claimed a username yet, send them back to step 1
  if (!profile || profile.username.startsWith("user_")) {
    redirect("/onboarding/username");
  }

  // NULL  = never visited step 2 → show the picker
  // []    = visited and skipped  → redirect away (don't re-show)
  // [...] = visited and chose    → redirect away
  const interests = profile.interests; // string[] | null
  const { next } = await searchParams;
  const destination = next && /^\/(?!\/)/.test(next) ? next : "/explore";

  if (interests !== null) {
    redirect(destination);
  }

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
