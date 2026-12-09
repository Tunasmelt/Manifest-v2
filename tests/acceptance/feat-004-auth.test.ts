import { randomBytes, randomUUID } from "node:crypto";
import { readdir, readFile, stat } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { applyMigrations, DbError } from "@manifest/db/sql";
import { exportJWK, generateKeyPair, SignJWT, type CryptoKey } from "jose";
import { Pool } from "pg";
import { afterAll, beforeAll, expect, it } from "vitest";
import type { Profile } from "@manifest/types";
import { accountForRequest } from "../../apps/web/lib/server/auth";
import { middleware } from "../../apps/web/middleware";
import { NextRequest } from "../../apps/web/node_modules/next/server.js";
import { createApiHandler } from "../../functions/neon/api";
import { createTokenVerifier } from "../../functions/neon/auth";

const databaseName = "manifest_feat004_test";
const defaultDatabaseUrl = `postgresql://manifest_test:manifest_test@127.0.0.1:55417/${databaseName}`;
const loopback = ["localhost", "127.0.0.1"];
const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const migrationsDir = resolve(repoRoot, "functions/neon/migrations");
const kid = "feat004-run-key";
const temporaryUsername = /^user_[0-9a-f]{24}$/;
const runTag = randomBytes(3).toString("hex");

let pool: Pool;
let jwksServer: Server;
let issuer: string;
let jwksUrl: string;
let signingKey: CryptoKey;
let outsiderKey: CryptoKey;
let verify: (token: string) => Promise<{ uid: string; name?: string }>;
let handler: (request: Request) => Promise<Response>;

async function migrationNames() {
  return (await readdir(migrationsDir)).filter((name) => name.endsWith(".sql"));
}

async function resetDatabase() {
  await pool.query("drop schema if exists manifest cascade");
  const { rows } = await pool.query<{ table: string | null }>("select to_regclass('manifest_meta.migrations')::text as table");
  if (rows[0]?.table) {
    await pool.query("delete from manifest_meta.migrations where name = any($1::text[])", [await migrationNames()]);
  }
}

beforeAll(async () => {
  const databaseUrl = new URL(process.env.MANIFEST_FEAT004_TEST_DATABASE_URL ?? defaultDatabaseUrl);
  if (!["postgres:", "postgresql:"].includes(databaseUrl.protocol) ||
      !loopback.includes(databaseUrl.hostname) || databaseUrl.pathname !== `/${databaseName}` ||
      databaseUrl.search || databaseUrl.hash) {
    throw new Error("Auth acceptance tests require the dedicated loopback Postgres test database.");
  }

  const pair = await generateKeyPair("EdDSA", { extractable: true });
  signingKey = pair.privateKey;
  outsiderKey = (await generateKeyPair("EdDSA", { extractable: true })).privateKey;
  const publicJwk = { ...(await exportJWK(pair.publicKey)), kid, alg: "EdDSA", use: "sig" };
  jwksServer = createServer((request, response) => {
    if (request.url === "/.well-known/jwks.json") {
      response.writeHead(200, { "content-type": "application/json" });
      response.end(JSON.stringify({ keys: [publicJwk] }));
      return;
    }
    response.writeHead(404);
    response.end();
  });
  await new Promise<void>((done) => jwksServer.listen(0, "127.0.0.1", done));
  const base = `http://127.0.0.1:${(jwksServer.address() as AddressInfo).port}`;
  issuer = `${base}/neon-auth`;
  jwksUrl = `${base}/.well-known/jwks.json`;

  pool = new Pool({ connectionString: databaseUrl.toString(), max: 10 });
  await resetDatabase();
  await applyMigrations(pool, migrationsDir);

  verify = createTokenVerifier({ jwksUrl, issuer });
  handler = createApiHandler({ pool, verify });
});

afterAll(async () => {
  try {
    if (pool) await resetDatabase();
  } finally {
    await Promise.all([
      pool?.end(),
      jwksServer && new Promise<void>((done) => jwksServer.close(() => done())),
    ]);
  }
});

interface TokenOptions {
  sub?: string;
  name?: string;
  issuer?: string;
  expiresAt?: number;
  key?: CryptoKey;
}

function mint(options: TokenOptions = {}) {
  const now = Math.floor(Date.now() / 1000);
  const claims = options.name === undefined ? {} : { name: options.name };
  return new SignJWT(claims)
    .setProtectedHeader({ alg: "EdDSA", kid })
    .setIssuer(options.issuer ?? issuer)
    .setSubject(options.sub ?? randomUUID())
    .setIssuedAt(now - 5)
    .setExpirationTime(options.expiresAt ?? now + 600)
    .sign(options.key ?? signingKey);
}

async function call(method: string, path: string, token?: string, body?: unknown) {
  const headers = new Headers();
  if (token) headers.set("authorization", `Bearer ${token}`);
  if (body !== undefined) headers.set("content-type", "application/json");
  return handler(new Request(`http://localhost${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  }));
}

async function profileOf(response: Response): Promise<Profile> {
  const payload = await response.json() as { data?: Profile };
  expect(response.status, JSON.stringify(payload)).toBe(200);
  expect(payload.data).toBeDefined();
  return payload.data!;
}

async function newUser(name?: string) {
  const sub = randomUUID();
  const token = await mint({ sub, name });
  const profile = await profileOf(await call("GET", "/v1/me", token));
  return { sub, token, profile };
}

async function rowCount(sql: string, params: unknown[]) {
  const { rows } = await pool.query<{ count: string }>(sql, params);
  return Number(rows[0].count);
}

function claimable(prefix: string) {
  return `${prefix}_${runTag}`;
}

it("[REQ-097.a] a token signed by a JWKS key with the configured issuer and unexpired exp is accepted and identifies the user by sub", async () => {
  const sub = randomUUID();
  const token = await mint({ sub, name: "Ada Writer" });
  expect(await verify(token)).toMatchObject({ uid: sub, name: "Ada Writer" });
  const profile = await profileOf(await call("GET", "/v1/me", token));
  expect(profile.id).toBe(sub);
});

it("[REQ-097.b] missing, expired, other-issuer and outside-JWKS tokens each get 401 and create no profile", async () => {
  const now = Math.floor(Date.now() / 1000);
  const cases: { label: string; sub: string; token?: string }[] = [];
  const missing = randomUUID();
  cases.push({ label: "missing", sub: missing });
  for (const [label, options] of [
    ["expired", { expiresAt: now - 120 }],
    ["other issuer", { issuer: "http://127.0.0.1:1/other-auth" }],
    ["outside JWKS", { key: outsiderKey }],
  ] as const) {
    const sub = randomUUID();
    cases.push({ label, sub, token: await mint({ sub, ...options }) });
  }

  for (const entry of cases) {
    const response = await call("GET", "/v1/me", entry.token);
    const body = await response.json() as { error?: unknown };
    expect(response.status, entry.label).toBe(401);
    expect(typeof body.error, entry.label).toBe("string");
    expect(await rowCount("select count(*) from manifest.profiles where id = $1", [entry.sub]), entry.label).toBe(0);
  }
  for (const entry of cases.filter((item) => item.token)) {
    await expect(verify(entry.token!), entry.label).rejects.toMatchObject({ kind: "forbidden" });
  }
});

it("[REQ-015.a] the first GET /v1/me creates a profile with a temporary username and display name; a repeat returns the same profile", async () => {
  const named = await newUser("Ada Writer");
  expect(named.profile).toMatchObject({ id: named.sub, displayName: "Ada Writer" });
  expect(named.profile.username).toMatch(temporaryUsername);
  expect(await profileOf(await call("GET", "/v1/me", named.token))).toEqual(named.profile);
  expect(await rowCount("select count(*) from manifest.profiles where id = $1", [named.sub])).toBe(1);

  const unnamed = await newUser();
  expect(unnamed.profile).toMatchObject({ id: unnamed.sub, displayName: "New writer" });
  expect(unnamed.profile.username).toMatch(temporaryUsername);
  expect(unnamed.profile.username).not.toBe(named.profile.username);
});

it("[REQ-016.a] claiming a free username replaces the temporary username and frees the temporary one", async () => {
  const user = await newUser("Ada Writer");
  const temporary = user.profile.username;
  const chosen = claimable("ada");
  const claimed = await profileOf(await call("PUT", "/v1/me/username", user.token, { username: chosen }));
  expect(claimed).toMatchObject({ id: user.sub, username: chosen });
  expect((await profileOf(await call("GET", "/v1/me", user.token))).username).toBe(chosen);
  expect(await rowCount("select count(*) from manifest.profiles where username = $1", [temporary])).toBe(0);
});

it("[REQ-016.b] claiming a username another profile holds returns 409 and leaves both profiles unchanged", async () => {
  const holder = await newUser("Holder");
  const taken = claimable("taken");
  await profileOf(await call("PUT", "/v1/me/username", holder.token, { username: taken }));
  const claimant = await newUser("Claimant");

  const response = await call("PUT", "/v1/me/username", claimant.token, { username: taken });
  expect(response.status).toBe(409);
  expect(await profileOf(await call("GET", "/v1/me", claimant.token))).toEqual(claimant.profile);
  expect((await profileOf(await call("GET", "/v1/me", holder.token))).username).toBe(taken);
});

it("[REQ-016.c] the database rejects reserved, non-temporary user_ and malformed usernames written with direct SQL", async () => {
  async function insert(username: string) {
    try {
      await pool.query(
        "insert into manifest.profiles (id, username, display_name, created_at) values ($1, $2, $3, now())",
        [randomUUID(), username, "Direct writer"]);
      return { ok: true as const };
    } catch (error) {
      const failure = DbError.from(error);
      return { ok: false as const, code: failure.code, kind: failure.kind, detail: failure.message };
    }
  }

  for (const username of ["admin", "editor", "user_bob", "ab", "Bad-Name", "a".repeat(31)]) {
    expect(await insert(username), username).toMatchObject({ ok: false, code: "23514", kind: "invalid" });
  }
  expect(await insert("user_" + randomBytes(12).toString("hex"))).toEqual({ ok: true });
});

it("[REQ-016.d] PUT /v1/me/interests saves interests without duplicates and GET /v1/me reads them back", async () => {
  const user = await newUser("Reader");
  const response = await call("PUT", "/v1/me/interests", user.token, { interests: ["fiction", "poetry", "fiction"] });
  expect(response.status).toBe(200);
  const interests = (await profileOf(await call("GET", "/v1/me", user.token))).interests;
  expect([...(interests ?? [])].sort()).toEqual(["fiction", "poetry"]);
});

it("[REQ-017.b] a signed-out app request is redirected with the original path and query", async () => {
  const origin = "http://localhost:3000";
  const response = await middleware(new NextRequest(`${origin}/studio?tab=drafts&order=recent`));
  expect(response.status).toBeGreaterThanOrEqual(300);
  expect(response.status).toBeLessThan(400);
  const location = new URL(response.headers.get("location") ?? "/", origin);
  expect(location.origin).toBe(origin);
  expect(location.pathname).toBe("/login");
  expect(location.searchParams.get("next")).toBe("/studio?tab=drafts&order=recent");
});

it("[EC-1] two users claiming the same username at once: exactly one succeeds and the other gets 409", async () => {
  const [first, second] = await Promise.all([newUser("First"), newUser("Second")]);
  const contested = claimable("shared");
  const responses = await Promise.all([first, second].map((user) =>
    call("PUT", "/v1/me/username", user.token, { username: contested })));
  expect(responses.map((response) => response.status).sort()).toEqual([200, 409]);
  const holders = await pool.query<{ id: string }>("select id from manifest.profiles where username = $1", [contested]);
  expect(holders.rows).toHaveLength(1);
  const loser = holders.rows[0].id === first.sub ? second : first;
  expect((await profileOf(await call("GET", "/v1/me", loser.token))).username).toBe(loser.profile.username);
});

it("[EC-2] concurrent first requests from one user create exactly one profile", async () => {
  const sub = randomUUID();
  const token = await mint({ sub, name: "Racer" });
  const profiles = await Promise.all(Array.from({ length: 6 }, async () => profileOf(await call("GET", "/v1/me", token))));
  expect(new Set(profiles.map((profile) => profile.username)).size).toBe(1);
  expect(await rowCount("select count(*) from manifest.profiles where id = $1", [sub])).toBe(1);
});

it("[EC-3] a profile that already has a claimed username cannot claim another (409)", async () => {
  const user = await newUser("Settled");
  const first = claimable("first");
  await profileOf(await call("PUT", "/v1/me/username", user.token, { username: first }));
  const response = await call("PUT", "/v1/me/username", user.token, { username: claimable("second") });
  expect(response.status).toBe(409);
  expect((await profileOf(await call("GET", "/v1/me", user.token))).username).toBe(first);
});

it("[ISS-1] Neon auth, API and profile modules and the web middleware do not import Firebase", async () => {
  const patterns = [
    /\b(?:import|export)\s[^;]*?\bfrom\s*["']([^"']+)["']/g,
    /\bimport\s*["']([^"']+)["']/g,
    /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g,
    /\brequire\s*\(\s*["']([^"']+)["']\s*\)/g,
  ];
  const serverDir = resolve(repoRoot, "apps/web/lib/server");
  const firebaseModule = resolve(serverDir, "firebase");

  async function existing(path: string) {
    try {
      return (await stat(path)).isFile();
    } catch {
      return false;
    }
  }
  async function resolveModule(from: string, specifier: string) {
    const base = resolve(dirname(from), specifier);
    for (const candidate of [base, base + ".ts", base + ".tsx", resolve(base, "index.ts"), resolve(base, "index.tsx")]) {
      if (await existing(candidate)) return candidate;
    }
    return undefined;
  }
  async function specifiersOf(file: string) {
    const text = await readFile(file, "utf8");
    return [...new Set(patterns.flatMap((pattern) => [...text.matchAll(pattern)].map((match) => match[1])))];
  }
  const show = (file: string) => relative(repoRoot, file).replace(/\\/g, "/");
  const isFirebase = (specifier: string) => /^(?:@firebase\/|firebase(?:-admin)?(?:\/|$))/.test(specifier);

  const offending: string[] = [];
  const neonFiles = ["functions/neon/auth.ts", "functions/neon/api.ts", "functions/neon/profiles.ts"]
    .map((path) => resolve(repoRoot, path));
  for (const file of neonFiles) {
    if (!(await existing(file))) continue;
    for (const specifier of await specifiersOf(file)) {
      if (isFirebase(specifier)) offending.push(`${show(file)}: ${specifier}`);
    }
  }

  const middlewareFile = resolve(repoRoot, "apps/web/middleware.ts");
  for (const specifier of await specifiersOf(middlewareFile)) {
    if (isFirebase(specifier)) {
      offending.push(`${show(middlewareFile)}: ${specifier}`);
      continue;
    }
    if (!specifier.startsWith(".")) continue;
    const target = resolve(dirname(middlewareFile), specifier);
    if (target === firebaseModule || target.startsWith(firebaseModule + ".")) {
      offending.push(`${show(middlewareFile)}: ${specifier}`);
    }
    const inServer = relative(serverDir, target);
    if (inServer.startsWith("..")) continue;
    const resolved = await resolveModule(middlewareFile, specifier);
    if (!resolved) continue;
    for (const nested of await specifiersOf(resolved)) {
      const nestedTarget = nested.startsWith(".") ? resolve(dirname(resolved), nested) : undefined;
      if (isFirebase(nested) || (nestedTarget && (nestedTarget === firebaseModule || nestedTarget.startsWith(firebaseModule + ".")))) {
        offending.push(`${show(resolved)}: ${nested}`);
      }
    }
  }
  expect(offending).toEqual([]);
});

it("[ISS-3] mobile sign-in, Neon Auth client and onboarding files exist and do not import Firebase or Firestore profiles", async () => {
  const patterns = [
    /\b(?:import|export)\s[^;]*?\bfrom\s*["']([^"']+)["']/g,
    /\bimport\s*["']([^"']+)["']/g,
    /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g,
    /\brequire\s*\(\s*["']([^"']+)["']\s*\)/g,
  ];
  const mobileRoot = resolve(repoRoot, "apps/mobile");
  const firebaseModule = resolve(mobileRoot, "lib/firebase");
  const show = (file: string) => relative(repoRoot, file).replace(/\\/g, "/");
  const isFirebasePackage = (specifier: string) => /^(?:@firebase\/|firebase(?:\/|$))/.test(specifier);
  const isProfilesModule = (specifier: string) => /^@manifest\/db\/profiles(?:\/|$)/.test(specifier);
  const targetOf = (from: string, specifier: string) => {
    if (specifier.startsWith(".")) return resolve(dirname(from), specifier);
    if (specifier.startsWith("@/")) return resolve(mobileRoot, specifier.slice(2));
    return undefined;
  };
  const isFirebaseModule = (target: string | undefined) =>
    target !== undefined && (target === firebaseModule || target.startsWith(firebaseModule + ".") ||
      target === resolve(firebaseModule, "index") || target.startsWith(resolve(firebaseModule, "index") + "."));

  const files = [
    "apps/mobile/lib/auth-context.tsx",
    "apps/mobile/lib/neon-auth.ts",
    "apps/mobile/app/(auth)/login.tsx",
    "apps/mobile/app/(auth)/signup.tsx",
    "apps/mobile/app/(auth)/forgot-password.tsx",
    "apps/mobile/app/onboarding/username.tsx",
    "apps/mobile/app/onboarding/interests.tsx",
  ];
  const missing: string[] = [];
  const offending: string[] = [];
  for (const path of files) {
    const file = resolve(repoRoot, path);
    let text: string;
    try {
      text = await readFile(file, "utf8");
    } catch {
      missing.push(path);
      continue;
    }
    const specifiers = [...new Set(patterns.flatMap((pattern) => [...text.matchAll(pattern)].map((match) => match[1])))];
    for (const specifier of specifiers) {
      if (isFirebasePackage(specifier) || isProfilesModule(specifier) || isFirebaseModule(targetOf(file, specifier))) {
        offending.push(`${show(file)}: ${specifier}`);
      }
    }
  }
  expect({ missing, offending }).toEqual({ missing: [], offending: [] });
});

it("[ISS-2] web accepts a Neon Auth token whose iss is the Auth origin and rejects the full base URL or another origin as iss", async () => {
  const authOrigin = new URL(jwksUrl).origin;
  const baseUrl = `${authOrigin}/neondb/auth`;
  const saved = { base: process.env.NEON_AUTH_BASE_URL, jwks: process.env.NEON_AUTH_JWKS_URL };
  const restore = (name: string, value: string | undefined) => {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  };
  const withBearer = (token: string) =>
    new Request("http://localhost:3000/studio", { headers: { authorization: `Bearer ${token}` } });
  try {
    process.env.NEON_AUTH_BASE_URL = baseUrl;
    process.env.NEON_AUTH_JWKS_URL = jwksUrl;

    const sub = randomUUID();
    const account = await accountForRequest(withBearer(await mint({ sub, issuer: authOrigin })));
    expect(account, "iss is the Auth origin").not.toBeNull();
    expect(account?.uid).toBe(sub);

    expect(await accountForRequest(withBearer(await mint({ issuer: baseUrl }))), "iss is the full base URL").toBeNull();
    expect(await accountForRequest(withBearer(await mint({ issuer: "http://127.0.0.1:1" }))), "iss is another origin").toBeNull();
  } finally {
    restore("NEON_AUTH_BASE_URL", saved.base);
    restore("NEON_AUTH_JWKS_URL", saved.jwks);
  }
});
