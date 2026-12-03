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

export async function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (pathname === "/api/auth/session") return NextResponse.next();
  const isOnboarding = includesPath(pathname, "/onboarding");
  const publicInteraction = request.method === "GET" && ["/api/comments", "/api/polls"].includes(pathname);
  const isPublic = pathname === "/" || publicInteraction || publicPaths.some((prefix) => includesPath(pathname, prefix));
  const session = request.cookies.get(sessionCookieName)?.value;
  const account = await accountForSession(session);

  if (!account) {
    if (isPublic) return NextResponse.next();
    if (includesPath(pathname, "/api")) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    const login = new URL("/login", request.url);
    login.searchParams.set("next", pathname + search);
    return NextResponse.redirect(login);
  }

  if (pathname === "/login" || pathname === "/signup") {
    return NextResponse.redirect(new URL(sanitiseNext(request.nextUrl.searchParams.get("next")), request.url));
  }

  if (process.env.MANIFEST_NEON_EDITOR_URL) {
    if (pathname === "/create" || includesPath(pathname, "/editor")) return NextResponse.next();
    if (isOnboarding) {
      const next = sanitiseNext(request.nextUrl.searchParams.get("next"));
      const target = next === "/create" || includesPath(next, "/editor") ? next : "/create";
      return NextResponse.redirect(new URL(target, request.url));
    }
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
