import { createServerClient } from "@supabase/ssr";
import type { Database } from "@manifest/db/types";
import { NextResponse, type NextRequest } from "next/server";
import { onboardingPath, sanitiseNext } from "./lib/auth-navigation";
import { accountForSession, getAccountProfile, sessionCookieName } from "./lib/server/firebase";

const publicPaths = [
  "/login", "/signup", "/forgot-password", "/explore", "/read", "/auth",
  "/api/explore/search", "/anthologies", "/collections", "/profile", "/privacy", "/terms", "/icon",
];

function includesPath(path: string, prefix: string) {
  return path === prefix || path.startsWith(prefix + "/");
}

async function legacyResponse(request: NextRequest): Promise<NextResponse | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key || !request.cookies.getAll().some(({ name }) => name.startsWith("sb-") && name.includes("-auth-token"))) {
    return null;
  }

  let response = NextResponse.next({ request });
  const supabase = createServerClient<Database>(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (values) => {
        for (const { name, value } of values) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of values) response.cookies.set(name, value, options);
      },
    },
  });
  const { data: { user } } = await supabase.auth.getUser();
  return user ? response : null;
}

export async function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (pathname === "/api/auth/session") return NextResponse.next();
  const isOnboarding = includesPath(pathname, "/onboarding");
  const publicInteraction = request.method === "GET" && ["/api/comments", "/api/polls"].includes(pathname)
    && Boolean(process.env.FIREBASE_PROJECT_ID ?? process.env.GCLOUD_PROJECT ?? process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID);
  const isPublic = pathname === "/" || publicInteraction || publicPaths.some((prefix) => includesPath(pathname, prefix));
  const session = request.cookies.get(sessionCookieName)?.value;
  const account = await accountForSession(session);

  if (!account) {
    // Existing Supabase sessions remain valid for routes not migrated in this slice.
    const legacy = !session && await legacyResponse(request);
    if (legacy) return legacy;
    if (isPublic) return NextResponse.next();
    if (includesPath(pathname, "/api")) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    const login = new URL("/login", request.url);
    login.searchParams.set("next", pathname + search);
    return NextResponse.redirect(login);
  }

  if (pathname === "/login" || pathname === "/signup") {
    return NextResponse.redirect(new URL(sanitiseNext(request.nextUrl.searchParams.get("next")), request.url));
  }

  if (!isPublic && !isOnboarding && !includesPath(pathname, "/api")) {
    const profile = await getAccountProfile(account.uid);
    if (!profile || profile.username.startsWith("user_")) {
      return NextResponse.redirect(new URL(onboardingPath("username", pathname + search), request.url));
    }
    if (profile.interests == null) {
      return NextResponse.redirect(new URL(onboardingPath("interests", pathname + search), request.url));
    }
  }
  return NextResponse.next();
}

export const config = {
  runtime: "nodejs",
  matcher: ["/((?!_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|woff2?)$).*)"],
};
