import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { mkdtempSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, beforeAll, expect, it } from "vitest";
import { NextRequest } from "../../apps/web/node_modules/next/server.js";
import { mobileGoogleCallback } from "../../apps/web/lib/auth/mobile-callback";

const origin = "https://manifest-review.example";
const verifierName = "neon_auth_session_verifier";
const verifier = "feat033-contract-verifier";
const destination = "/studio?tab=drafts&order=recent";
const challenge = "__Secure-neon-auth.session_challenge=feat033.challenge";
const legacyChallenge = "__Secure-neon-auth.session_challange=feat033.challenge";
const sessionCookie = "__Secure-neon-auth.session_token=feat033.signed-session";
const names = ["NEON_AUTH_BASE_URL", "NEON_AUTH_COOKIE_SECRET", "NEON_AUTH_JWKS_URL"] as const;
const previous = new Map<string, string | undefined>();
const requests: { path: string; cookie: string }[] = [];
let mode: "success" | "rejected" | "unavailable" = "success";
let server: Server;
let base: string;
let bundleDirectory: string;
let middleware: typeof import("../../apps/web/middleware").middleware;

beforeAll(async () => {
  // Loopback Auth protocol only. The app invokes the installed Neon SDK, not an SDK substitute.
  server = createServer((request, response) => {
    const url = new URL(request.url!, base);
    requests.push({ path: url.pathname + url.search, cookie: request.headers.cookie ?? "" });
    response.setHeader("content-type", "application/json");
    if (request.method !== "GET" || url.pathname !== "/neondb/auth/get-session") {
      response.writeHead(404).end(JSON.stringify({ error: "Unknown local Auth request" }));
      return;
    }
    if (url.searchParams.has(verifierName)) {
      if (mode !== "success") {
        response.writeHead(mode === "rejected" ? 403 : 503).end(JSON.stringify({
          code: mode === "rejected" ? "INVALID_VERIFIER" : "UPSTREAM_FAILURE",
          message: "private-upstream-detail-do-not-expose",
        }));
        return;
      }
      if (url.searchParams.get(verifierName) !== verifier ||
          ![challenge, legacyChallenge].includes(request.headers.cookie ?? "")) {
        response.writeHead(403).end(JSON.stringify({ code: "INVALID_VERIFIER" }));
        return;
      }
      response.setHeader("set-cookie", `${sessionCookie}; Path=/; Secure; HttpOnly; SameSite=None`);
    } else if (!(request.headers.cookie ?? "").includes(sessionCookie)) {
      response.writeHead(401).end(JSON.stringify({ code: "NO_SESSION" }));
      return;
    }
    const now = new Date().toISOString();
    response.end(JSON.stringify({
      session: { id: "feat033-session", userId: "feat033-author", token: "feat033.signed-session",
        expiresAt: new Date(Date.now() + 600_000).toISOString(), createdAt: now, updatedAt: now },
      user: { id: "feat033-author", email: "author@example.invalid", name: "Review Author",
        emailVerified: true, createdAt: now, updatedAt: now },
    }));
  });
  await new Promise<void>(done => server.listen(0, "127.0.0.1", done));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  for (const name of names) previous.set(name, process.env[name]);
  process.env.NEON_AUTH_BASE_URL = base + "/neondb/auth";
  process.env.NEON_AUTH_JWKS_URL = base + "/unused-jwks";
  process.env.NEON_AUTH_COOKIE_SECRET = "feat033-local-cookie-secret-at-least-32-characters";
  // Next resolves extensionless public entry points through its bundler. Reproduce that build
  // using the actual installed Next files; no HTTP/Auth module is replaced with a test double.
  const webRequire = createRequire(resolve("apps/web/package.json"));
  const { build } = createRequire(resolve("functions/package.json"))("esbuild");
  bundleDirectory = mkdtempSync(join(tmpdir(), "manifest-feat033-callback-"));
  const bundle = join(bundleDirectory, "callback.cjs");
  await build({
    stdin: { contents: 'export { middleware } from "./apps/web/middleware"; export { auth } from "./apps/web/lib/auth/server";',
      resolveDir: process.cwd(), loader: "ts" },
    bundle: true, platform: "node", target: "node22", format: "cjs", outfile: bundle, logLevel: "silent",
    plugins: [{ name: "actual-next-public-entry-points", setup(builder: {
      onResolve(filter: { filter: RegExp }, callback: (args: { path: string }) => { path: string; external: true }): void;
    }) {
      builder.onResolve({ filter: /^next(?:\/.*)?$/ }, args => ({ path: webRequire.resolve(args.path), external: true }));
    } }],
  });
  const application = webRequire(bundle) as {
    middleware: typeof middleware; auth: typeof import("../../apps/web/lib/auth/server").auth;
  };
  middleware = application.middleware;
  // Validate the loopback protocol with the public SDK middleware before testing app integration.
  // This prevents a missing fixture field from masquerading as the callback integration defect.
  expectExchange(await application.auth.middleware({ loginUrl: "/login" })(callback()));
});

afterAll(async () => {
  for (const name of names) {
    const value = previous.get(name);
    if (value === undefined) delete process.env[name]; else process.env[name] = value;
  }
  server.closeAllConnections();
  await new Promise<void>((done, reject) => server.close(error => error ? reject(error) : done()));
  if (bundleDirectory) rmSync(bundleDirectory, { recursive: true, force: true });
});

function callback(value = verifier, cookie: string | null = challenge, next = destination) {
  const url = new URL("/onboarding/username", origin);
  url.searchParams.set("next", next);
  url.searchParams.set(verifierName, value);
  return new NextRequest(url, { headers: cookie ? { cookie } : {} });
}

function expectExchange(response: Response, next = destination) {
  expect([303, 307]).toContain(response.status);
  const location = new URL(response.headers.get("location") ?? "", origin);
  expect(location.origin).toBe(origin);
  expect(location.pathname).toBe("/onboarding/username");
  expect(location.searchParams.get("next")).toBe(next);
  expect(location.searchParams.has(verifierName)).toBe(false);
  const cookie = response.headers.getSetCookie().find(value => value.startsWith(sessionCookie + ";"));
  expect(cookie, "the actual SDK session cookie reaches the browser").toBeDefined();
  expect(cookie).toMatch(/;\s*Secure(?:;|$)/i);
  expect(cookie).toMatch(/;\s*HttpOnly(?:;|$)/i);
}

it("[REQ-141.c] exchanges a Google callback before the author guard and preserves a clean onboarding destination", async () => {
  mode = "success";
  for (const cookie of [challenge, legacyChallenge]) {
    const start = requests.length;
    const response = await middleware(callback(verifier, cookie));
    expectExchange(response);
    const exchange = requests.slice(start).filter(item => new URL(item.path, base).searchParams.has(verifierName));
    expect(exchange).toHaveLength(1);
    expect(exchange[0].cookie).toBe(cookie);
  }
  const unsafe = callback(verifier, challenge, "https://outside.example/private");
  expectExchange(await middleware(unsafe), "/explore");
});

it("[EC-1] refuses unbound or rejected Google returns without session cookies or verifier-bearing login destinations", async () => {
  const attempts = [
    { request: callback(), mode: "rejected", upstream: true },
    { request: callback(), mode: "unavailable", upstream: true },
    { request: callback(verifier, null), mode: "success", upstream: false },
    { request: callback(""), mode: "success", upstream: false },
    { request: callback("bad verifier"), mode: "success", upstream: false },
    { request: callback("x".repeat(4097)), mode: "success", upstream: false },
    { request: callback(), mode: "success", upstream: false, duplicate: true },
  ] as const;
  for (const attempt of attempts) {
    mode = attempt.mode;
    let request = attempt.request;
    if ("duplicate" in attempt) {
      const duplicate = new URL(request.url);
      duplicate.searchParams.append(verifierName, "another-verifier");
      request = new NextRequest(duplicate, { headers: request.headers });
    }
    const start = requests.length;
    const response = await middleware(request);
    expect(response.status).not.toBe(200);
    expect(response.headers.getSetCookie().filter(cookie =>
      /^__Secure-neon-auth\.session_token=[^;]/.test(cookie) && !/;\s*max-age=0(?:;|$)/i.test(cookie))).toEqual([]);
    const visible = decodeURIComponent((response.headers.get("location") ?? "") + " " + await response.text());
    expect(visible).not.toContain(verifierName);
    expect(visible).not.toContain(verifier);
    expect(visible).not.toContain("another-verifier");
    expect(visible).not.toContain("private-upstream-detail-do-not-expose");
    expect(requests.length > start).toBe(attempt.upstream);
  }
});

it("[EC-2] keeps native callback relay independent while the web callback exchanges its own challenge", async () => {
  mode = "success";
  const state = "b3".repeat(24);
  const nativeURL = new URL("/auth/mobile", origin);
  nativeURL.searchParams.set("state", state);
  nativeURL.searchParams.set(verifierName, verifier);
  const start = requests.length;
  const nativeRequest = new NextRequest(nativeURL, { headers: { cookie: challenge } });
  const allowed = await middleware(nativeRequest);
  expect(allowed.status).toBe(200);
  expect(allowed.headers.get("x-middleware-next")).toBe("1");
  expect(allowed.headers.getSetCookie()).toEqual([]);
  expect(requests.length).toBe(start);
  const relay = mobileGoogleCallback(nativeRequest);
  expect(relay.status).toBe(303);
  const target = new URL(relay.headers.get("location")!);
  expect(target.protocol + "//" + target.host + target.pathname).toBe("manifest://auth/google");
  expect(target.searchParams.get("state")).toBe(state);
  expect(target.searchParams.get(verifierName)).toBe(verifier);
  expect(relay.headers.get("cache-control")).toBe("no-store");
  expect(relay.headers.get("referrer-policy")).toBe("no-referrer");
  for (const invalid of ["?state=bad", `?state=${state}&${verifierName}=one&${verifierName}=two`]) {
    expect(mobileGoogleCallback(new Request(origin + "/auth/mobile" + invalid)).status).toBe(400);
  }
  // The two callback surfaces must coexist: adding web exchange must neither consume native
  // challenges above nor leave browser callbacks trapped behind the ordinary signed-out guard.
  expectExchange(await middleware(callback()));
});
