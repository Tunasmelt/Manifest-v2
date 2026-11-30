import { NextResponse } from "next/server";
import { firebaseAuth, sessionCookieName, sessionMaxAge } from "../../../../lib/server/firebase";

export async function POST(request: Request): Promise<Response> {
  const url = new URL(request.url);
  if (request.headers.get("origin") !== url.origin) {
    return Response.json({ error: "Invalid origin." }, { status: 403 });
  }

  const token = request.headers.get("authorization")?.match(/^Bearer ([^\s]+)$/i)?.[1];
  if (!token) return Response.json({ error: "Authentication required." }, { status: 401 });

  const auth = firebaseAuth();
  try {
    const decoded = await auth.verifyIdToken(token, true);
    const age = Date.now() / 1000 - decoded.auth_time;
    if (age < -60 || age > 300) {
      return Response.json({ error: "Please sign in again." }, { status: 401 });
    }
    const session = await auth.createSessionCookie(token, { expiresIn: sessionMaxAge * 1000 });
    const response = NextResponse.json({ ok: true });
    response.cookies.set(sessionCookieName, session, {
      httpOnly: true,
      secure: url.protocol === "https:" || (process.env.NODE_ENV === "production" &&
        !process.env.FIREBASE_AUTH_EMULATOR_HOST),
      sameSite: "lax",
      path: "/",
      maxAge: sessionMaxAge,
    });
    response.headers.set("cache-control", "no-store");
    return response;
  } catch (error) {
    const code = (error as { code?: string } | null)?.code;
    if (code?.startsWith("auth/")) {
      return Response.json({ error: "Sign-in could not be verified." }, { status: 401 });
    }
    throw error;
  }
}
