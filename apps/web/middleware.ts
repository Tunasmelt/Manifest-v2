import { NextResponse, type NextRequest } from "next/server";
import { onboardingPath, sanitiseNext } from "./lib/auth-navigation";
import { accountForRequest, profileForAccount } from "./lib/server/auth";

const publicPaths = [
  "/login", "/signup", "/forgot-password", "/explore", "/read", "/auth",
  "/api/explore/search", "/anthologies", "/collections", "/profile", "/privacy", "/terms", "/icon",
];

function includesPath(path: string, prefix: string) {
  return path === prefix || path.startsWith(prefix + "/");
}

export async function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (includesPath(pathname, "/api/auth")) return NextResponse.next();
  if (request.method === "GET" && pathname === "/onboarding/username" && request.nextUrl.searchParams.has("neon_auth_session_verifier")) {
    const values = request.nextUrl.searchParams.getAll("neon_auth_session_verifier");
    const failed = (status = 400) => NextResponse.json({ error: "Sign-in could not be completed. Please try again." }, {
      status, headers: { "cache-control": "no-store", "referrer-policy": "no-referrer" },
    });
    const challenge = (request.headers.get("cookie") ?? "").split(";").some((part) =>
      /^__Secure-neon-auth\.session_chall[ae]nge=\S+$/.test(part.trim()));
    if (values.length !== 1 || !/^[A-Za-z0-9._~-]{1,4096}$/.test(values[0] ?? "") || !challenge) {
      return failed();
    }
    try {
      // Complete the SDK's challenge exchange before the ordinary signed-out guard.
      const { auth } = await import("./lib/auth/server");
      const response = await auth.middleware({ loginUrl: "/login" })(request);
      const location = response.headers.get("location");
      const target = location ? new URL(location, request.url) : null;
      if ([303, 307].includes(response.status) && target?.origin === request.nextUrl.origin && target.pathname === pathname &&
          !target.searchParams.has("neon_auth_session_verifier") &&
          response.headers.getSetCookie().some(cookie => /^__Secure-neon-auth\.session_token=[^;]/.test(cookie))) {
        response.headers.set("location", new URL(onboardingPath("username", request.nextUrl.searchParams.get("next")), request.url).toString());
        response.headers.set("cache-control", "no-store");
        response.headers.set("referrer-policy", "no-referrer");
        return response;
      }
    } catch {
      return failed(503);
    }
    // SDK login redirects can retain callback query parameters; never forward those on failure.
    return failed();
  }
  const isOnboarding = includesPath(pathname, "/onboarding");
  const publicInteraction = request.method === "GET" && ["/api/comments", "/api/polls"].includes(pathname);
  const isPublic = pathname === "/" || publicInteraction || publicPaths.some((prefix) => includesPath(pathname, prefix));
  const account = await accountForRequest(request);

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

  if (!isPublic && !isOnboarding && !includesPath(pathname, "/api")) {
    let profile: Awaited<ReturnType<typeof profileForAccount>>;
    try {
      profile = await profileForAccount(account);
    } catch {
      return NextResponse.json({ error: "Your profile could not be loaded. Please try again." }, {
        status: 503,
        headers: { "cache-control": "no-store", "retry-after": "5" },
      });
    }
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
