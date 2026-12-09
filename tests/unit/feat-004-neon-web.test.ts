import { expect, it } from "vitest";
import { accountForRequest, hasNeonSessionCookie } from "../../apps/web/lib/server/auth";
import { signedInCallbackURL } from "../../apps/web/lib/auth-navigation";

it("treats a Neon Auth session cookie whose token cannot be fetched as signed out", async () => {
  process.env.NEON_AUTH_JWKS_URL = "http://127.0.0.1:1/jwks";
  process.env.NEON_AUTH_BASE_URL = "http://127.0.0.1:1/neondb/auth";
  try {
    expect(await accountForRequest(new Request("http://localhost:3000/studio", {
      headers: { cookie: "__Secure-neon-auth.session_token=abc" },
    }))).toBeNull();
  } finally {
    delete process.env.NEON_AUTH_JWKS_URL;
    delete process.env.NEON_AUTH_BASE_URL;
  }
});

it("sends Google sign-in back to onboarding on the same origin and keeps a safe next", () => {
  expect(signedInCallbackURL("http://localhost:3000", "/studio?tab=drafts"))
    .toBe("http://localhost:3000/onboarding/username?next=%2Fstudio%3Ftab%3Ddrafts");
  expect(signedInCallbackURL("http://localhost:3000", "//evil.test"))
    .toBe("http://localhost:3000/onboarding/username?next=%2Fexplore");
});

it("detects a non-empty Neon Auth session cookie only", () => {
  expect(hasNeonSessionCookie(null)).toBe(false);
  expect(hasNeonSessionCookie("theme=dark; manifest_session=abc")).toBe(false);
  expect(hasNeonSessionCookie("__Secure-neon-auth.session_token=")).toBe(false);
  expect(hasNeonSessionCookie("__Secure-neon-auth.local.session_data=x")).toBe(false);
  expect(hasNeonSessionCookie("theme=dark; __Secure-neon-auth.session_token=abc.def")).toBe(true);
});
