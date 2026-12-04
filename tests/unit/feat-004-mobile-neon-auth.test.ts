import { expect, it } from "vitest";
import { authErrorText, createNeonAuth, NeonAuthError, sessionCookieFrom } from "../../apps/mobile/lib/neon-auth";

it("reads auth error codes as the same text as web", () => {
  expect(authErrorText(new NeonAuthError("", 401, "INVALID_EMAIL_OR_PASSWORD"), "Sign-in failed.")).toBe("Wrong email or password.");
  expect(authErrorText({ code: "invalid_credentials" }, "Sign-in failed.")).toBe("Wrong email or password.");
  expect(authErrorText(new NeonAuthError("User exists", 422, "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL"), "Sign-up failed."))
    .toBe("An account with this email already exists.");
  expect(authErrorText({ error: { code: "INVALID_EMAIL_OR_PASSWORD" } }, "Sign-in failed.")).toBe("Wrong email or password.");
  expect(authErrorText(new NeonAuthError("Password too short", 400, "PASSWORD_TOO_SHORT"), "x")).toBe("Password too short");
  expect(authErrorText(new NeonAuthError("", 500), "Sign-in failed.")).toBe("Sign-in failed.");
  expect(authErrorText(null, "Sign-in failed.")).toBe("Sign-in failed.");
});

it("signs in with the stored signed cookie and deletes it on sign-out even when the call fails", async () => {
  const store = memoryStore();
  let failSignOut = false;
  const auth = createNeonAuth({
    baseUrl: "https://auth.example", origin: "https://app.example", store,
    fetch: async (url) => {
      if (String(url).endsWith("/sign-in/email")) {
        return new Response(JSON.stringify({ token: "raw", user: { id: "u1", email: "a@b.c" } }), {
          status: 200,
          headers: { "set-cookie": "__Secure-neon-auth.session_token=raw.sig; Path=/; HttpOnly" },
        });
      }
      if (failSignOut) throw new Error("offline");
      return new Response("{}", { status: 200 });
    },
  });
  expect(await auth.signInEmail({ email: "a@b.c", password: "pw" })).toMatchObject({ id: "u1", email: "a@b.c" });
  expect(store.items.get("neon_auth_session_cookie")).toBe("__Secure-neon-auth.session_token=raw.sig");
  failSignOut = true;
  await auth.signOut();
  expect(store.items.size).toBe(0);
});

function jwt(exp: number) {
  const part = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  return `${part({ alg: "EdDSA" })}.${part({ sub: "u1", exp })}.sig`;
}

function memoryStore(initial: Record<string, string> = {}) {
  const items = new Map(Object.entries(initial));
  return {
    items,
    getItemAsync: async (key: string) => items.get(key) ?? null,
    setItemAsync: async (key: string, value: string) => { items.set(key, value); },
    deleteItemAsync: async (key: string) => { items.delete(key); },
  };
}

it("caches the access token until a minute before exp, then fetches a new one", async () => {
  let clock = 1_000_000_000_000;
  const exp = clock / 1000 + 600;
  const calls: { url: string; init: RequestInit }[] = [];
  const auth = createNeonAuth({
    baseUrl: "https://auth.example/neondb/auth/",
    origin: "https://app.example",
    store: memoryStore({ neon_auth_session_cookie: "__Secure-neon-auth.session_token=s.sig" }),
    now: () => clock,
    fetch: async (url, init) => {
      calls.push({ url: String(url), init: init ?? {} });
      return new Response(JSON.stringify({ token: jwt(exp) }), { status: 200 });
    },
  });

  const first = await auth.accessToken();
  clock += 500_000; // 100 s before exp
  expect(await auth.accessToken()).toBe(first);
  expect(calls).toHaveLength(1);
  expect(calls[0].url).toBe("https://auth.example/neondb/auth/token");
  const headers = new Headers(calls[0].init.headers);
  expect(headers.get("cookie")).toBe("__Secure-neon-auth.session_token=s.sig");
  expect(headers.get("origin")).toBe("https://app.example");
  expect(calls[0].init.credentials).toBe("omit");

  clock += 50_000; // 50 s before exp
  await auth.accessToken();
  expect(calls).toHaveLength(2);
});

it("has no access token without a stored session cookie", async () => {
  const auth = createNeonAuth({
    baseUrl: "https://auth.example", origin: "https://app.example", store: memoryStore(),
    fetch: async () => { throw new Error("no call expected"); },
  });
  expect(await auth.accessToken()).toBeNull();
});

it("takes the signed session cookie out of a set-cookie header with several cookies", () => {
  const header = [
    "__Secure-neon-auth.session_token=abc.def%3D; Max-Age=604800; Path=/; HttpOnly; Secure; SameSite=None",
    "__Secure-neon-auth.session_data=xyz; Expires=Thu, 11 Dec 2026 10:00:00 GMT; Path=/",
  ].join(", ");
  expect(sessionCookieFrom(header)).toBe("__Secure-neon-auth.session_token=abc.def%3D");
});

it("finds no session cookie when the header lacks it, clears it, or is missing", () => {
  expect(sessionCookieFrom("other=1; Path=/")).toBeNull();
  expect(sessionCookieFrom("__Secure-neon-auth.session_token=; Max-Age=0; Path=/")).toBeNull();
  expect(sessionCookieFrom(null)).toBeNull();
});
