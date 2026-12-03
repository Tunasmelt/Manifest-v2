import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { basename, dirname, join, relative, resolve } from "node:path";
import { expect, it } from "vitest";

const root = process.cwd();
const sourceRoots = ["apps", "packages", "functions"];
const generated = new Set([
  ".git", ".harness", ".next", ".expo", ".turbo", "node_modules", "coverage", "dist", "build", "out",
]);

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (generated.has(entry.name) || path === join(root, "functions", "lib")) return [];
      return files(path);
    }
    if (!entry.isFile()) return [];
    if (entry.name.startsWith(".env") && entry.name !== ".env.example") return [];
    return [path];
  });
}

function textMentions(paths: string[], mention: RegExp): string[] {
  return paths.map(path => [path, relative(root, path).replaceAll("\\", "/")] as const)
    .filter(([path, name]) => mention.test(name) || mention.test(readFileSync(path, "utf8")))
    .map(([, name]) => name);
}

function supabaseDependencies(paths: string[]): string[] {
  const sections = ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies", "overrides", "resolutions"];
  return paths.flatMap(path => {
    const manifest = JSON.parse(readFileSync(path, "utf8"));
    return [...sections.map(section => manifest[section]), manifest.pnpm?.overrides].flatMap(dependencies =>
      Object.entries(dependencies ?? {}).flatMap(([name, version]) =>
        /supabase/i.test(name) || /supabase/i.test(String(version))
          ? [relative(root, path) + " -> " + name] : [],
      ),
    );
  });
}

function runNode(
  cwd: string,
  args: string[],
  timeout = 15_000,
  env = process.env,
) {
  const result = spawnSync(process.execPath, args, {
    cwd, env, timeout, shell: false, encoding: "utf8", windowsHide: true, maxBuffer: 4 * 1024 * 1024,
  });
  return {
    status: result.status,
    output: [result.stdout, result.stderr, result.error?.message].filter(Boolean).join("\n"),
  };
}

function runCheck(script: string, fixtures: Record<string, string>) {
  const fixtureRoot = mkdtempSync(join(tmpdir(), "manifest-feat014-"));
  try {
    for (const dir of sourceRoots) mkdirSync(join(fixtureRoot, dir), { recursive: true });
    for (const [name, content] of Object.entries(fixtures)) {
      const target = join(fixtureRoot, name);
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, content);
    }
    return runNode(root, [resolve(root, "scripts", script), fixtureRoot]);
  } finally {
    rmSync(fixtureRoot, { recursive: true, force: true });
  }
}

it("[REQ-062.a] ships Firebase source and configuration without the legacy provider or migrations", () => {
  const appFiles = sourceRoots.flatMap(source => files(join(root, source)));
  const remnants = textMentions(appFiles, /supabase/i);
  if (existsSync(join(root, "supabase"))) remnants.push("supabase/");
  expect(remnants).toEqual([]);
});

it("[REQ-062.b] declares no Supabase dependencies in workspace manifests", () => {
  const manifests = files(root).filter(path => basename(path) === "package.json");
  expect(supabaseDependencies(manifests)).toEqual([]);
});

it("[REQ-063.a] ships neither the AI assist route nor its reader or editor entry points", () => {
  const appFiles = sourceRoots.flatMap(source => files(join(root, source)));
  expect(textMentions(appFiles, /ai-assist|AI[ _-]+assist|AIAssistPanel/i)).toEqual([]);
});

it("[REQ-064.a] rejects upward imports and Firebase Admin in client code", () => {
  const script = "check-dependencies.mjs";
  expect(existsSync(join(root, "scripts", script))).toBe(true);

  const workspaces = {
    "packages/db/package.json": '{"name":"@manifest/db","exports":{".":"./src/index.ts"}}',
    "packages/db/src/index.ts": "export const data = 1;",
  };
  const upwards = runCheck(script, {
    ...workspaces,
    "packages/core/src/probe.ts": 'import { data } from "@manifest/db"; export { data };',
  });
  expect(upwards.status, upwards.output).toBe(1);
  expect(upwards.output).toContain("probe.ts");

  const adminClient = runCheck(script, {
    "apps/web/app/probe/client.tsx": '"use client"; import { getAuth } from "firebase-admin/auth"; export const client = getAuth;',
  });
  expect(adminClient.status, adminClient.output).toBe(1);
  expect(adminClient.output).toContain("client.tsx");

  const valid = runCheck(script, {
    ...workspaces,
    "apps/web/lib/server/firebase.ts": 'import { getAuth } from "firebase-admin/auth"; export const admin = getAuth;',
    "apps/web/lib/actions/load.ts": '"use server"; import { admin } from "../server/firebase"; import { data } from "@manifest/db"; export async function load() { return admin() && data; }',
    "apps/web/app/probe/Client.tsx": '"use client"; import { load } from "../../lib/actions/load"; export const client = load;',
  });
  expect(valid.status, valid.output).toBe(0);
});

it("[REQ-064.b] rejects catch blocks that turn failed reads into fallback data", () => {
  const script = "check-no-mocks.mjs";
  expect(existsSync(join(root, "scripts", script))).toBe(true);

  const invalid = runCheck(script, {
    "packages/db/src/load.ts": "export async function load() { try { return await Promise.reject(Error()); } catch { return []; } }",
  });
  expect(invalid.status, invalid.output).toBe(1);
  expect(invalid.output).toContain("load.ts");

  const valid = runCheck(script, {
    "packages/db/src/load.ts": "export async function load() { try { return await Promise.reject(Error()); } catch (error) { throw new Error(String(error)); } }",
  });
  expect(valid.status, valid.output).toBe(0);
});

it("[EC-1] builds the web and typechecks both apps with Firebase emulator configuration", () => {
  const web = join(root, "apps", "web");
  const mobile = join(root, "apps", "mobile");
  expect(supabaseDependencies([join(root, "package.json"), join(web, "package.json"), join(mobile, "package.json")])).toEqual([]);

  const env = { ...process.env };
  for (const name of Object.keys(env)) {
    if (/SUPABASE|ANTHROPIC|OPENAI|GOOGLE_APPLICATION_CREDENTIALS|FIREBASE_CONFIG/i.test(name)) delete env[name];
  }
  const firestore = process.env.FIRESTORE_EMULATOR_HOST;
  const auth = process.env.FIREBASE_AUTH_EMULATOR_HOST;
  const storage = process.env.FIREBASE_STORAGE_EMULATOR_HOST;
  for (const host of [firestore, auth, storage]) {
    expect(host).toMatch(/^(127\.0\.0\.1|localhost):\d+$/);
  }
  Object.assign(env, {
    CI: "1",
    NEXT_TELEMETRY_DISABLED: "1",
    GCLOUD_PROJECT: "demo-manifest",
    GOOGLE_CLOUD_PROJECT: "demo-manifest",
    FIREBASE_PROJECT_ID: "demo-manifest",
    NEXT_PUBLIC_FIREBASE_PROJECT_ID: "demo-manifest",
    NEXT_PUBLIC_FIREBASE_API_KEY: "demo-key",
    NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: "demo-manifest.firebaseapp.com",
    NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL: "http://" + auth,
    FIREBASE_STORAGE_BUCKET: "demo-manifest.appspot.com",
    EXPO_PUBLIC_FIREBASE_PROJECT_ID: "demo-manifest",
    EXPO_PUBLIC_FIREBASE_API_KEY: "demo-key",
    EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR_URL: "http://" + auth,
    EXPO_PUBLIC_FIRESTORE_EMULATOR_HOST: firestore,
    EXPO_PUBLIC_FIREBASE_STORAGE_EMULATOR_HOST: storage,
  });
  const next = createRequire(join(web, "package.json")).resolve("next/dist/bin/next");
  const tsc = createRequire(join(root, "package.json")).resolve("typescript/bin/tsc");
  for (const [label, cwd, args, timeout] of [
    ["web production build", web, [next, "build"], 165_000],
    ["web typecheck", web, [tsc, "--noEmit"], 25_000],
    ["mobile typecheck", mobile, [tsc, "--noEmit"], 25_000],
  ] as const) {
    const result = runNode(cwd, [...args], timeout, env);
    expect(result.status, label + "\n" + result.output).toBe(0);
  }
}, 225_000);
