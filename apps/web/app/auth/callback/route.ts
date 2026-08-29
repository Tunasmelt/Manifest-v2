import { NextResponse } from "next/server";
import { createServerClient } from "@/lib/supabase/server";

// Guard against open-redirect: only allow relative paths starting with /
function sanitiseNext(value: string | null, fallback = "/explore"): string {
  if (!value) return fallback;
  if (/^\/(?!\/)/.test(value)) return value;
  return fallback;
}

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const next = sanitiseNext(searchParams.get("next"));

  if (code) {
    const supabase = await createServerClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);

    if (!error) {
      // Check if onboarding is needed
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (user) {
        const { data: profile } = await supabase
          .from("profiles")
          .select("username")
          .eq("id", user.id)
          .single();

        if (!profile || profile.username.startsWith("user_")) {
          // Carry the original next destination through onboarding via a query param
          const dest = next !== "/explore" ? `?next=${encodeURIComponent(next)}` : "";
          return NextResponse.redirect(`${origin}/onboarding/username${dest}`);
        }
      }

      return NextResponse.redirect(`${origin}${next}`);
    }
  }

  return NextResponse.redirect(`${origin}/login?error=auth_callback_failed`);
}
