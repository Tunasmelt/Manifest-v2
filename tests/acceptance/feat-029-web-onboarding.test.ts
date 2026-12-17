import { randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { fileURLToPath } from "node:url";
import { Client, Pool } from "pg";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { applyMigrations } from "@manifest/db/sql";
import { middleware } from "../../apps/web/middleware";
import { NextRequest } from "../../apps/web/node_modules/next/server.js";
import { sanitiseNext, onboardingPath, signedInCallbackURL } from "../../apps/web/lib/auth-navigation";
import { createApiHandler } from "../../functions/neon/api";
import { createTokenVerifier } from "../../functions/neon/auth";

const databaseName = "manifest_feat029_test";
const databaseUrl = `postgresql://manifest_test:manifest_test@127.0.0.1:55417/${databaseName}`;
const appOrigin = "https://manifest.example";
const envNames = ["NEON_AUTH_BASE_URL", "NEON_AUTH_JWKS_URL", "MANIFEST_API_URL", "MANIFEST_NEON_EDITOR_URL"] as const;
const previousEnv = new Map<string, string | undefined>();
const mode = { missingProfile: false, failedProfile: false };
const upstreamDetail = "private database connection and stack details";
let pool: Pool;
let server: Server;
let api: ReturnType<typeof createApiHandler>;
let base: string;
let signingKey: Awaited<ReturnType<typeof generateKeyPair>>["privateKey"];

beforeAll(async () => {
  // Fixed loopback database only; no environment-selected or hosted database is touched.
  const admin = new Client({ connectionString: "postgresql://manifest_test:manifest_test@127.0.0.1:55417/postgres" });
  await admin.connect();
  try {
    if (!(await admin.query("select 1 from pg_database where datname = $1", [databaseName])).rowCount) {
      await admin.query(`create database ${databaseName}`);
    }
  } finally { await admin.end(); }
  pool = new Pool({ connectionString: databaseUrl });
  await pool.query("drop schema if exists manifest cascade");
  await pool.query("drop schema if exists manifest_meta cascade");
  await applyMigrations(pool, fileURLToPath(new URL("../../functions/neon/migrations/", import.meta.url)));
  const pair = await generateKeyPair("EdDSA", { extractable: true });
  signingKey = pair.privateKey;
  const key = { ...await exportJWK(pair.publicKey), kid: "feat029-local", alg: "EdDSA", use: "sig" };
  server = createServer(async (incoming, outgoing) => {
    try {
      if (incoming.url === "/.well-known/jwks.json") {
        outgoing.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ keys: [key] }));
        return;
      }
      if (incoming.method === "GET" && incoming.url === "/v1/me" && (mode.failedProfile || mode.missingProfile)) {
        outgoing.writeHead(mode.failedProfile ? 503 : 404, { "content-type": "application/json" })
          .end(JSON.stringify({ error: mode.failedProfile ? upstreamDetail : "Profile not ready" }));
        return;
      }
      const chunks: Buffer[] = [];
      for await (const chunk of incoming) chunks.push(Buffer.from(chunk));
      const headers = new Headers();
      for (const [name, value] of Object.entries(incoming.headers)) if (value) headers.set(name, Array.isArray(value) ? value.join(", ") : value);
      const bytes = Buffer.concat(chunks);
      const response = await api(new Request(base + incoming.url, {
        method: incoming.method, headers, ...(bytes.length ? { body: bytes } : {}),
      }));
      outgoing.writeHead(response.status, Object.fromEntries(response.headers));
      outgoing.end(Buffer.from(await response.arrayBuffer()));
    } catch { outgoing.writeHead(500).end("Local profile request failed"); }
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  api = createApiHandler({ pool, verify: createTokenVerifier({ issuer: base, jwksUrl: base + "/.well-known/jwks.json" }) });
  for (const name of envNames) previousEnv.set(name, process.env[name]);
  process.env.NEON_AUTH_BASE_URL = base + "/neondb/auth";
  process.env.NEON_AUTH_JWKS_URL = base + "/.well-known/jwks.json";
  process.env.MANIFEST_API_URL = base;
  process.env.MANIFEST_NEON_EDITOR_URL = base + "/editor";
});

afterEach(() => { mode.failedProfile = false; mode.missingProfile = false; });
afterAll(async () => {
  for (const name of envNames) {
    const value = previousEnv.get(name);
    if (value === undefined) delete process.env[name]; else process.env[name] = value;
  }
  await Promise.all([pool?.end(), server && new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()))]);
});

async function actor() {
  const uid = randomUUID();
  const token = await new SignJWT({ name: "Local author" }).setProtectedHeader({ alg: "EdDSA", kid: "feat029-local" })
    .setIssuer(base).setSubject(uid).setIssuedAt().setExpirationTime("10m").sign(signingKey);
  return { uid, token };
}
async function profileWrite(token: string, path: string, body?: object) {
  const response = await fetch(base + path, { method: body ? "PUT" : "GET", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const payload = await response.json();
  expect(response.status, JSON.stringify(payload)).toBe(200);
  return payload.data;
}
function route(path: string, token?: string, method = "GET") {
  return middleware(new NextRequest(appOrigin + path, { method, headers: token ? { authorization: `Bearer ${token}` } : {} }));
}
function expectAllowed(response: Response) {
  expect(response.status).toBe(200);
  expect(response.headers.get("x-middleware-next")).toBe("1");
  expect(response.headers.get("location")).toBeNull();
}
function expectRedirect(response: Response, path: string, next?: string) {
  expect(response.status).toBe(307);
  const location = new URL(response.headers.get("location") ?? "", appOrigin);
  expect(location.origin).toBe(appOrigin);
  expect(location.pathname).toBe(path);
  if (next !== undefined) expect(location.searchParams.get("next")).toBe(next);
}
async function observed<T>(promise: Promise<T>): Promise<{ value?: T; error?: unknown }> {
  try { return { value: await promise }; } catch (error) { return { error }; }
}

it("[REQ-132.a] lets a new author reach each onboarding step and guards app routes with the Neon editor configured", async () => {
  const author = await actor();
  const destination = "/studio?tab=drafts&order=recent";
  mode.missingProfile = true;
  expectAllowed(await route(onboardingPath("username", destination), author.token));
  expectRedirect(await route("/create", author.token), "/onboarding/username", "/create");
  mode.missingProfile = false;
  const profile = await profileWrite(author.token, "/v1/me");
  expect(profile.username).toMatch(/^user_/);
  expectAllowed(await route(onboardingPath("username", destination), author.token));
  expectRedirect(await route(destination, author.token), "/onboarding/username", destination);
  await profileWrite(author.token, "/v1/me/username", { username: "writer_" + author.uid.replace(/-/g, "").slice(0, 12) });
  expectAllowed(await route(onboardingPath("interests", destination), author.token));
  expectRedirect(await route("/create", author.token), "/onboarding/interests", "/create");
  await profileWrite(author.token, "/v1/me/interests", { interests: ["fiction"] });
  expectAllowed(await route(destination, author.token));
});

it("[REQ-133.a] restores safe document routes without admitting auth or onboarding return loops", async () => {
  for (const unsafe of ["/onboarding/username", "/login?next=/studio", "/auth/mobile", "/api/auth/token", "/studio/../onboarding/interests", "https://other.example/studio", "//other.example", "/\\other.example", "/\n/other.example"]) {
    expect(sanitiseNext(unsafe), unsafe).toBe("/explore");
  }
  const author = await actor();
  await profileWrite(author.token, "/v1/me/username", { username: "writer_" + author.uid.replace(/-/g, "").slice(0, 12) });
  await profileWrite(author.token, "/v1/me/interests", { interests: [] });
  const safe = "/editor/59554732-111a-4094-98dc-e0ce4b744470?mode=canvas&note=a%2Fb";
  expect(sanitiseNext(safe)).toBe(safe);
  for (const step of ["username", "interests"] as const) {
    expect(new URL(onboardingPath(step, safe), appOrigin).searchParams.get("next")).toBe(safe);
  }
  expect(new URL(signedInCallbackURL(appOrigin, safe)).searchParams.get("next")).toBe(safe);
  expectRedirect(await route("/login?next=" + encodeURIComponent(safe), author.token), "/editor/59554732-111a-4094-98dc-e0ce4b744470");
  expectAllowed(await route(safe, author.token));
  expectAllowed(await route("/create", author.token));
});

it("[EC-1] denies incomplete editor access and preserves signed-out, public and callback route policies", async () => {
  const author = await actor();
  const editor = "/editor/59554732-111a-4094-98dc-e0ce4b744470?mode=canvas";
  expectRedirect(await route(editor, author.token), "/onboarding/username", editor);
  for (const protectedPath of [editor, "/create", "/studio?tab=drafts"]) {
    expectRedirect(await route(protectedPath), "/login", protectedPath);
  }
  expect((await route("/api/documents/example/state", undefined, "PATCH")).status).toBe(401);
  for (const path of ["/", "/explore", "/read/example", "/auth/mobile?state=local", "/api/auth/token", "/api/comments", "/api/polls"]) {
    expectAllowed(await route(path));
  }
  for (const path of ["/explore", "/read/example", "/auth/mobile?state=local"]) expectAllowed(await route(path, author.token));
});

it("[EC-2] returns a recoverable private failure when the author's profile cannot be read", async () => {
  const author = await actor();
  mode.failedProfile = true;
  for (const path of ["/create", "/editor/59554732-111a-4094-98dc-e0ce4b744470", "/studio"]) {
    const result = await observed(route(path, author.token));
    expect(result.error).toBeUndefined();
    expect(result.value?.status).toBe(503);
    const response = result.value!;
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(Number(response.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(response.headers.get("location")).toBeNull();
    expect(await response.text()).not.toContain(upstreamDetail);
  }
  mode.failedProfile = false;
  expectRedirect(await route("/create", author.token), "/onboarding/username", "/create");
});
