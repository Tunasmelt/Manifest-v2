import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { exportJWK, generateKeyPair, SignJWT, type CryptoKey } from "jose";
import { afterAll, beforeAll, expect, it } from "vitest";
import type { Profile } from "@manifest/types";
import { applyEditorMigration, createEditorPool } from "../../functions/neon/editor";

const databaseName = "manifest_feat017_test";
const defaultDatabaseUrl = `postgresql://manifest_test:manifest_test@127.0.0.1:55417/${databaseName}`;
const loopback = ["localhost", "127.0.0.1"];
const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const kid = "feat017-run-key";

// Environment the editor entry reads; saved and restored around the suite.
const touchedEnv = [
  "DATABASE_URL", "MANIFEST_NEON_RUNTIME_DATABASE_URL", "NEON_AUTH_JWKS_URL", "NEON_AUTH_BASE_URL",
  "FIREBASE_PROJECT_ID", "MANIFEST_NEON_WEB_SECRET",
] as const;
const savedEnv = new Map<string, string | undefined>();

let pool: ReturnType<typeof createEditorPool> | undefined;
let jwksServer: Server | undefined;
let authOrigin: string;
let authBaseUrl: string;
let signingKey: CryptoKey;
let outsiderKey: CryptoKey;
let webSecret: string;
let entry: { fetch: (request: Request) => Promise<Response> } | undefined;
let entryError: unknown;

beforeAll(async () => {
  const databaseUrl = new URL(process.env.MANIFEST_TEST_DATABASE_URL ?? defaultDatabaseUrl);
  if (!["postgres:", "postgresql:"].includes(databaseUrl.protocol) ||
      !loopback.includes(databaseUrl.hostname) || databaseUrl.pathname !== `/${databaseName}` ||
      databaseUrl.search || databaseUrl.hash) {
    throw new Error("Neon editor auth acceptance tests require the dedicated loopback Postgres test database.");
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
  await new Promise<void>((done) => jwksServer!.listen(0, "127.0.0.1", done));
  authOrigin = `http://127.0.0.1:${(jwksServer.address() as AddressInfo).port}`;
  authBaseUrl = `${authOrigin}/neondb/auth`;

  pool = createEditorPool(databaseUrl.toString());
  const sql = await readFile(new URL("../../functions/neon/001-editor.sql", import.meta.url), "utf8");
  await applyEditorMigration(pool, sql);

  // A deployment that still carries the retired Firebase project and web signing secret must not
  // re-enable either path, so both are present while the entry loads.
  webSecret = randomBytes(32).toString("hex");
  for (const name of touchedEnv) savedEnv.set(name, process.env[name]);
  delete process.env.MANIFEST_NEON_RUNTIME_DATABASE_URL;
  process.env.DATABASE_URL = databaseUrl.toString();
  process.env.NEON_AUTH_JWKS_URL = `${authOrigin}/.well-known/jwks.json`;
  process.env.NEON_AUTH_BASE_URL = authBaseUrl;
  process.env.FIREBASE_PROJECT_ID = "demo-manifest";
  process.env.MANIFEST_NEON_WEB_SECRET = webSecret;
  try {
    entry = (await import("../../functions/neon/index.ts")).default;
  } catch (error) {
    entryError = error;
  }
});

afterAll(async () => {
  for (const [name, value] of savedEnv) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
  await Promise.all([
    pool?.end(),
    jwksServer && new Promise<void>((done) => jwksServer!.close(() => done())),
  ]);
});

function editorEntry() {
  expect(entryError, `the editor entry failed to load: ${String(entryError)}`).toBeUndefined();
  expect(typeof entry?.fetch).toBe("function");
  return entry!;
}

function mint(options: { sub?: string; issuer?: string; key?: CryptoKey; name?: string } = {}) {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT(options.name === undefined ? {} : { name: options.name })
    .setProtectedHeader({ alg: "EdDSA", kid })
    .setIssuer(options.issuer ?? authOrigin)
    .setSubject(options.sub ?? randomUUID())
    .setIssuedAt(now - 5)
    .setExpirationTime(now + 600)
    .sign(options.key ?? signingKey);
}

function webAssertion(uid: string) {
  const claims = Buffer.from(JSON.stringify({ uid, exp: Math.floor(Date.now() / 1000) + 30 })).toString("base64url");
  const signature = createHmac("sha256", webSecret).update(claims).digest("base64url");
  return `Manifest-Web ${claims}.${signature}`;
}

function profileRequest(authorization?: string) {
  const headers = new Headers({ "content-type": "application/json" });
  if (authorization) headers.set("authorization", authorization);
  return editorEntry().fetch(new Request("http://localhost/editor", {
    method: "POST", headers, body: JSON.stringify({ kind: "profile" }),
  }));
}

async function profileOf(response: Response): Promise<Profile> {
  const payload = await response.json() as { data?: Profile };
  expect(response.status, JSON.stringify(payload)).toBe(200);
  expect(payload.data).toBeDefined();
  return payload.data!;
}

async function profileRows(id: string) {
  const { rows } = await pool!.query<{ count: number }>(
    "select count(*)::int as count from manifest_editor.profiles where id = $1", [id]);
  return rows[0]!.count;
}

it("[REQ-071.a] the editor entry initializes one Postgres profile for a Neon Auth token issued by the Auth origin", async () => {
  const sub = randomUUID();
  const token = await mint({ sub, name: "Ada Writer" });
  const first = await profileOf(await profileRequest(`Bearer ${token}`));
  const second = await profileOf(await profileRequest(`Bearer ${token}`));

  expect(first.id).toBe(sub);
  expect(second).toEqual(first);
  expect(await profileRows(sub)).toBe(1);
});

it("[REQ-071.b] the editor entry answers 401 to a Manifest-Web assertion, an outside-JWKS token, a base-URL issuer and a missing token", async () => {
  const cases: { label: string; sub: string; authorization?: string }[] = [];
  const webSub = randomUUID();
  cases.push({ label: "Manifest-Web assertion", sub: webSub, authorization: webAssertion(webSub) });
  const outsideSub = randomUUID();
  cases.push({ label: "outside JWKS", sub: outsideSub, authorization: `Bearer ${await mint({ sub: outsideSub, key: outsiderKey })}` });
  const baseSub = randomUUID();
  cases.push({ label: "issuer is the full Auth base URL", sub: baseSub, authorization: `Bearer ${await mint({ sub: baseSub, issuer: authBaseUrl })}` });
  cases.push({ label: "missing token", sub: randomUUID() });

  for (const entryCase of cases) {
    const response = await profileRequest(entryCase.authorization);
    expect(response.status, entryCase.label).toBe(401);
    expect(await profileRows(entryCase.sub), entryCase.label).toBe(0);
  }
});

it("[REQ-074.b] [ISS-1] the Neon editor entry, web and mobile editor files import no Firebase or Firestore document modules and drop the preview switch", async () => {
  const files = [
    "functions/neon/index.ts",
    "apps/web/lib/server/neon-editor.ts",
    "apps/web/lib/actions/documents.ts",
    "apps/web/app/(app)/create/page.tsx",
    "apps/web/app/(editor)/editor/[id]/page.tsx",
    "apps/mobile/lib/neon-editor.ts",
    "apps/mobile/app/(tabs)/create/index.tsx",
    "apps/mobile/app/editor/[id].tsx",
  ];
  const patterns = [
    /\b(?:import|export)\s[^;]*?\bfrom\s*["']([^"']+)["']/g,
    /\bimport\s*["']([^"']+)["']/g,
    /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g,
    /\brequire\s*\(\s*["']([^"']+)["']\s*\)/g,
  ];
  const show = (file: string) => relative(repoRoot, file).replace(/\\/g, "/");
  const forbiddenPackage = (specifier: string) =>
    /^(?:@firebase\/|firebase(?:-admin)?(?:\/|$)|@manifest\/db\/(?:documents|pages|publish)(?:\/|$|\.))/.test(specifier);
  const forbiddenModules = ["apps/web/lib/server/firebase", "apps/mobile/lib/firebase"].map((path) => resolve(repoRoot, path));
  const functionsSrc = resolve(repoRoot, "functions/src");
  const isForbiddenTarget = (target: string) =>
    forbiddenModules.some((module) => target === module || target.startsWith(module + ".") ||
      target === resolve(module, "index") || target.startsWith(resolve(module, "index") + ".")) ||
    target === functionsSrc || !relative(functionsSrc, target).startsWith("..");
  const targetOf = (file: string, specifier: string) => {
    if (specifier.startsWith(".")) return resolve(dirname(file), specifier);
    if (specifier.startsWith("@/")) {
      const app = file.startsWith(resolve(repoRoot, "apps/mobile")) ? "apps/mobile" : "apps/web";
      return resolve(repoRoot, app, specifier.slice(2));
    }
    return undefined;
  };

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
    const specifiers = [...new Set(patterns.flatMap((pattern) => [...text.matchAll(pattern)].map((match) => match[1]!)))];
    for (const specifier of specifiers) {
      const target = targetOf(file, specifier);
      if (forbiddenPackage(specifier) || (target !== undefined && isForbiddenTarget(target))) {
        offending.push(`${show(file)}: ${specifier}`);
      }
    }
    for (const word of ["isNeonEditorPreview", "neonEditorPreview"]) {
      if (text.includes(word)) offending.push(`${show(file)}: mentions ${word}`);
    }
  }
  expect({ missing, offending }).toEqual({ missing: [], offending: [] });
});
