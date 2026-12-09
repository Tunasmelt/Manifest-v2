import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { expect, it } from "vitest";
import { createNeonAuth, type SecureStoreLike } from "../../apps/mobile/lib/neon-auth";
import { createGoogleSignIn } from "../../apps/mobile/lib/google-auth";
import { mobileGoogleCallback } from "../../apps/web/lib/auth/mobile-callback";

const state = "a7".repeat(24);
const oldCookie = "__Secure-neon-auth.session_token=existing.signed-session";
const newCookie = "__Secure-neon-auth.session_token=new.signed-session";
const cookieKey = "neon_auth_session_cookie";
const user = { id: "google-author", email: "author@example.test", name: "Author" };
const appUri = "manifest://auth/google";

async function observed<T>(promise: Promise<T>): Promise<{ value?: T; error?: unknown }> {
  try { return { value: await promise }; } catch (error) { return { error }; }
}

// HTTP contract responses model the observed managed-Neon protocol shape. This server does not
// verify Google identities; real consent and native screen behaviour remain explicit review gates.
async function contract() {
  const values = new Map<string, string>([[cookieKey, oldCookie]]);
  const writes: string[] = [];
  const store: SecureStoreLike = {
    async getItemAsync(key) { return values.get(key) ?? null; },
    async setItemAsync(key, value) { writes.push(value); values.set(key, value); },
    async deleteItemAsync(key) { values.delete(key); },
  };
  const requests: { path: string; body: Record<string, unknown>; cookie: string; origin: string }[] = [];
  const mode = { challenge: true, legacy: false, offHost: false, wrongPath: false, sessionCookie: true, sessionUser: true, reject: false };
  let base = "";
  const server = createServer(async (request, response) => {
    const parts: Buffer[] = [];
    for await (const part of request) parts.push(Buffer.from(part));
    const text = Buffer.concat(parts).toString("utf8");
    requests.push({ path: request.url!, body: text ? JSON.parse(text) : {}, cookie: request.headers.cookie ?? "", origin: request.headers.origin ?? "" });
    response.setHeader("content-type", "application/json");
    if (request.url === "/neondb/auth/sign-in/social") {
      if (mode.challenge) response.setHeader("set-cookie", [`__Secure-neon-auth.session_${mode.legacy ? "challange" : "challenge"}=attempt.challenge; Path=/; Secure; HttpOnly`, "irrelevant=value; Path=/"]);
      response.end(JSON.stringify({ url: mode.offHost ? "https://untrusted.example/sign-in" : `${base}${mode.wrongPath ? "/other" : "/neondb/auth/sign-in/social/init"}?token=contract-only`, redirect: true }));
      return;
    }
    const path = new URL(request.url!, base);
    if (path.pathname === "/neondb/auth/get-session") {
      if (mode.reject) { response.statusCode = 403; response.end(JSON.stringify({ code: "INVALID_VERIFIER", message: "Verifier rejected" })); return; }
      if (path.searchParams.has("neon_auth_session_verifier") && mode.sessionCookie) {
        response.setHeader("set-cookie", `${newCookie}; Path=/; Secure; HttpOnly`);
      }
      response.end(JSON.stringify({ session: { id: "session-contract" }, user: mode.sessionUser ? user : null }));
      return;
    }
    response.statusCode = 404;
    response.end("{}");
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const auth = createNeonAuth({ baseUrl: `${base}/neondb/auth`, origin: "https://manifest.example", store });
  const callbackUrl = "https://manifest.example/auth/mobile";
  const close = () => new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  const callback = (overrides: { state?: string; uri?: string; verifier?: string } = {}) => {
    const result = new URL(overrides.uri ?? appUri);
    result.searchParams.set("state", overrides.state ?? state);
    result.searchParams.set("neon_auth_session_verifier", overrides.verifier ?? "contract-verifier");
    return result.toString();
  };
  return { auth, callbackUrl, callback, base, values, writes, requests, mode, close };
}

it("[REQ-124.a] signs an author in through the matching Neon challenge and restores the session", async () => {
  const c = await contract();
  const opened: { url: string; redirect: string }[] = [];
  try {
    const google = createGoogleSignIn({ auth: c.auth, callbackUrl: c.callbackUrl, randomState: () => state,
      async openSession(url, redirect) { opened.push({ url, redirect }); return { type: "success", url: c.callback() }; } });
    const result = await observed(google.signIn());
    expect(result.error).toBeUndefined();
    expect(result.value).toEqual(user);
    expect(c.requests[0]).toMatchObject({ path: "/neondb/auth/sign-in/social", body: { provider: "google" }, origin: "https://manifest.example" });
    const callback = new URL(String(c.requests[0].body.callbackURL));
    expect(callback.origin + callback.pathname).toBe(c.callbackUrl);
    expect(callback.searchParams.get("state")).toBe(state);
    expect(opened).toEqual([{ url: `${c.base}/neondb/auth/sign-in/social/init?token=contract-only`, redirect: appUri }]);
    const exchange = c.requests[1];
    expect(new URL(exchange.path, c.base).searchParams.get("neon_auth_session_verifier")).toBe("contract-verifier");
    expect(exchange.cookie).toBe("__Secure-neon-auth.session_challenge=attempt.challenge");
    expect(c.writes).toEqual([newCookie]);
    expect(await c.auth.currentSession()).toEqual(user);
    expect(c.requests.at(-1)?.cookie).toBe(newCookie);
    c.mode.legacy = true;
    expect((await observed(google.signIn())).value).toEqual(user);
    expect(c.requests.at(-1)?.cookie).toBe("__Secure-neon-auth.session_challange=attempt.challenge");
  } finally { await c.close(); }
});

it("[REQ-125.a] relays only the verifier and state to the fixed app URI and prevents caching", async () => {
  const relay = async (query: string) => observed(Promise.resolve().then(() => mobileGoogleCallback(new Request(`https://manifest.example/auth/mobile?${query}`))));
  const result = await relay(`state=${state}&neon_auth_session_verifier=contract-verifier&redirect=https://untrusted.example&session_token=secret`);
  expect(result.error).toBeUndefined();
  const response = result.value!;
  expect(response.status).toBe(303);
  expect(response.headers.get("cache-control")).toContain("no-store");
  expect(response.headers.get("referrer-policy")).toBe("no-referrer");
  const target = new URL(response.headers.get("location")!);
  expect(target.origin + target.pathname).toBe(new URL(appUri).origin + new URL(appUri).pathname);
  expect(target.protocol).toBe("manifest:");
  expect(target.hostname).toBe("auth");
  expect([...target.searchParams.keys()].sort()).toEqual(["neon_auth_session_verifier", "state"]);
  expect(target.searchParams.get("state")).toBe(state);
  expect(target.searchParams.get("neon_auth_session_verifier")).toBe("contract-verifier");
  for (const query of ["neon_auth_session_verifier=x", `state=bad&neon_auth_session_verifier=x`, `state=${state}&state=${state}&neon_auth_session_verifier=x`, `state=${state}&neon_auth_session_verifier=a&neon_auth_session_verifier=b`, `state=${state}&neon_auth_session_verifier=`, `state=${state}&neon_auth_session_verifier=${"x".repeat(4097)}`, `state=${state}&neon_auth_session_verifier=%0Aevil`]) {
    const invalid = await relay(query);
    expect(invalid.error).toBeUndefined();
    expect(invalid.value!.status).toBe(400);
    expect(invalid.value!.headers.get("location")).toBeNull();
  }
  const failure = (await relay(`state=${state}&error_description=provider-secret`)).value!;
  expect(failure.status).toBe(303);
  const failureTarget = new URL(failure.headers.get("location")!);
  expect(failureTarget.searchParams.get("error")).toBeTruthy();
  expect(failureTarget.toString()).not.toContain("provider-secret");
  expect(failureTarget.searchParams.has("neon_auth_session_verifier")).toBe(false);
});

it("[REQ-126.a] preserves the session on cancellation, mismatched callbacks and incomplete exchanges", async () => {
  const c = await contract();
  try {
    let result: { type: string; url?: string } = { type: "cancel" };
    const google = createGoogleSignIn({ auth: c.auth, callbackUrl: c.callbackUrl, randomState: () => state, async openSession() { return result; } });
    expect(await observed(google.signIn())).toEqual({ value: null });
    for (const type of ["dismiss", "cancel"]) {
      result = { type };
      expect(await google.signIn()).toBeNull();
      expect(c.values.get(cookieKey)).toBe(oldCookie);
    }
    for (const url of [c.callback({ state: "b8".repeat(24) }), c.callback({ uri: "https://untrusted.example/auth/google" }), c.callback({ uri: "manifest://auth/other" })]) {
      const before = c.requests.length;
      result = { type: "success", url };
      expect((await observed(google.signIn())).error).toBeDefined();
      expect(c.requests.slice(before).filter(r => r.path.includes("get-session"))).toHaveLength(0);
      expect(c.values.get(cookieKey)).toBe(oldCookie);
    }
    result = { type: "success", url: c.callback() };
    for (const missing of ["sessionUser", "sessionCookie"] as const) {
      c.mode.sessionUser = true; c.mode.sessionCookie = true; c.mode[missing] = false;
      expect((await observed(google.signIn())).error).toBeDefined();
      expect(c.values.get(cookieKey)).toBe(oldCookie);
      expect(c.writes).toEqual([]);
    }
  } finally { await c.close(); }
});

it("[EC-1] rejects overlapping sign-in and clears busy state after cancellation and failure", async () => {
  const c = await contract();
  let finish: ((result: { type: string }) => void) | undefined;
  let opens = 0;
  try {
    const google = createGoogleSignIn({ auth: c.auth, callbackUrl: c.callbackUrl, randomState: () => state,
      openSession() { opens++; return new Promise(resolve => { finish = resolve; }); } });
    const first = observed(google.signIn());
    for (let i = 0; i < 50 && !finish; i++) await new Promise(resolve => setTimeout(resolve, 10));
    expect(opens).toBe(1);
    expect((await observed(google.signIn())).error).toBeDefined();
    expect(c.requests).toHaveLength(1);
    finish!({ type: "cancel" });
    expect(await first).toEqual({ value: null });
    c.mode.challenge = false;
    expect((await observed(google.signIn())).error).toBeDefined();
    c.mode.challenge = true;
    const retry = observed(google.signIn());
    for (let i = 0; i < 50 && opens < 2; i++) await new Promise(resolve => setTimeout(resolve, 10));
    expect(opens).toBe(2);
    finish!({ type: "dismiss" });
    expect(await retry).toEqual({ value: null });
    expect(c.values.get(cookieKey)).toBe(oldCookie);
    expect(c.writes).toEqual([]);
  } finally { finish?.({ type: "cancel" }); await c.close(); }
});

it("[EC-2] refuses invalid starts before opening the browser and preserves a rejected verifier session", async () => {
  const c = await contract();
  let opens = 0;
  try {
    const google = createGoogleSignIn({ auth: c.auth, callbackUrl: c.callbackUrl, randomState: () => state,
      async openSession() { opens++; return { type: "cancel" }; } });
    expect(await observed(google.signIn())).toEqual({ value: null });
    opens = 0;
    for (const invalid of ["challenge", "offHost", "wrongPath"] as const) {
      c.mode.challenge = invalid !== "challenge";
      c.mode.offHost = invalid === "offHost";
      c.mode.wrongPath = invalid === "wrongPath";
      expect((await observed(google.signIn())).error).toBeDefined();
      expect(opens).toBe(0);
      expect(c.values.get(cookieKey)).toBe(oldCookie);
    }
    c.mode.challenge = true; c.mode.offHost = false; c.mode.wrongPath = false; c.mode.reject = true;
    const rejected = createGoogleSignIn({ auth: c.auth, callbackUrl: c.callbackUrl, randomState: () => state,
      async openSession() { return { type: "success", url: c.callback() }; } });
    expect((await observed(rejected.signIn())).error).toBeDefined();
    expect(c.requests.at(-1)?.path).toContain("neon_auth_session_verifier=contract-verifier");
    expect(c.values.get(cookieKey)).toBe(oldCookie);
    expect(c.writes).toEqual([]);
  } finally { await c.close(); }
});
