import { createServerClient, type SetAllCookies } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import type { Database } from "@manifest/db/types";

type CookieSetArgs = Parameters<SetAllCookies>[0];

// Paths that don't require authentication
const PUBLIC_PATHS = [
  "/",
  "/login",
  "/signup",
  "/forgot-password",
  "/explore",
  "/read",
  "/auth",
  "/anthologies",   // public anthology overview pages
  "/collections",   // public editorial collections
  "/profile",       // public profile pages
];

// Paths that require auth but bypass the onboarding check
// (onboarding itself must be reachable while username is still a placeholder)
const ONBOARDING_PATHS = ["/onboarding"];

function isPublicPath(pathname: string) {
  return PUBLIC_PATHS.some(
    (p) => pathname === p || pathname.startsWith(p + "/")
  );
}

function isOnboardingPath(pathname: string) {
  return ONBOARDING_PATHS.some(
    (p) => pathname === p || pathname.startsWith(p + "/")
  );
}

// Sanitise the `next` redirect param — only allow relative paths within our origin.
// Guards against open-redirect attacks (e.g. next=//evil.com).
function sanitiseNext(value: string | null): string {
  if (!value) return "/explore";
  // Must be a relative path starting with a single /
  if (/^\/(?!\/)/.test(value)) return value;
  return "/explore";
}

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient<Database>(
    process.env["NEXT_PUBLIC_SUPABASE_URL"]!,
    process.env["NEXT_PUBLIC_SUPABASE_ANON_KEY"]!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet: CookieSetArgs) {
          for (const { name, value } of cookiesToSet) {
            request.cookies.set(name, value);
          }
          response = NextResponse.next({ request });
          for (const { name, value, options } of cookiesToSet) {
            response.cookies.set(name, value, options);
          }
        },
      },
    }
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { pathname } = request.nextUrl;

  // Redirect authenticated users away from pure auth pages (not /auth/callback)
  if (user && (pathname === "/login" || pathname === "/signup")) {
    return NextResponse.redirect(new URL("/explore", request.url));
  }

  // Protect all non-public, non-onboarding routes
  if (!user && !isPublicPath(pathname) && !isOnboardingPath(pathname)) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  // Redirect unauthenticated users away from onboarding
  if (!user && isOnboardingPath(pathname)) {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};

export { sanitiseNext };
