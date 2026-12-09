// FEAT-025: nothing in the shipped code, configuration or tests depends on Firebase; Neon is the only backend.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { basename, dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const self = fileURLToPath(import.meta.url);
const sourceRoots = ["apps", "packages", "functions"];
const skipped = new Set([
  ".git", ".harness", "node_modules", ".next", ".expo", ".turbo", "dist", "build", "out", "coverage", "android", "ios",
]);
const sourceFile = /\.[cm]?[jt]sx?$/;
const extensions = [".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs"];
const firebaseModules = ["apps/web/lib/server/firebase", "apps/mobile/lib/firebase", "functions/src"];
const statement = /\b(import|export)\s+(type\s+)?([^;]*?)\bfrom\s*["']([^"']+)["']|\bimport\s*["']([^"']+)["']|\bimport\s*\(\s*["']([^"']+)["']\s*\)|\brequire\s*\(\s*["']([^"']+)["']\s*\)/g;

const name = (path: string) => relative(root, path).replaceAll("\\", "/");
const firebasePackage = (specifier: string) =>
  /^(?:@firebase\/|firebase(?:-admin|-functions|-tools)?(?:\/|$))/.test(specifier);

function walk(dir: string, keep: (path: string) => boolean = path => sourceFile.test(path)): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (skipped.has(entry.name) || path === join(root, "functions", "lib")) return [];
      return walk(path, keep);
    }
    return entry.isFile() && keep(path) ? [path] : [];
  });
}

function imports(text: string) {
  return [...text.matchAll(statement)].map(match => ({
    specifier: (match[4] ?? match[5] ?? match[6] ?? match[7])!,
    clause: match[3] ?? "",
  }));
}

function within(target: string, module: string) {
  const base = resolve(root, module);
  return target === base || target.startsWith(base + ".") || !relative(base, target).startsWith("..");
}

// Resolves a specifier to an absolute path stem: relative, "@/" (the importing app) and "@manifest/<pkg>[/<sub>]".
function resolveBase(file: string, specifier: string): string | undefined {
  if (specifier.startsWith(".")) return resolve(dirname(file), specifier);
  const app = /^apps[\\/]([^\\/]+)[\\/]/.exec(relative(root, file))?.[1];
  if (specifier.startsWith("@/") && app) return resolve(root, "apps", app, specifier.slice(2));
  const [, pkg, sub] = /^@manifest\/([^/]+)(?:\/(.+))?$/.exec(specifier) ?? [];
  if (!pkg) return undefined;
  const manifest = join(root, "packages", pkg, "package.json");
  const exported = existsSync(manifest) ? JSON.parse(readFileSync(manifest, "utf8")).exports : undefined;
  const target = typeof exported === "string" ? (sub ? undefined : exported) : exported?.[sub ? "./" + sub : "."];
  return typeof target === "string"
    ? resolve(root, "packages", pkg, target)
    : resolve(root, "packages", pkg, "src", sub ?? "index");
}

function resolveFile(base: string | undefined): string | undefined {
  if (!base) return undefined;
  const stem = base.replace(/\.(?:jsx?|mjs|cjs)$/, "");
  return [base, ...extensions.flatMap(ext => [stem + ext, join(stem, "index" + ext)])]
    .find(path => existsSync(path) && statSync(path).isFile());
}

function runNode(cwd: string, args: string[], timeout = 60_000, env: NodeJS.ProcessEnv = process.env) {
  const result = spawnSync(process.execPath, args, {
    cwd, env, timeout, shell: false, encoding: "utf8", windowsHide: true, maxBuffer: 16 * 1024 * 1024,
  });
  return { status: result.status, output: [result.stdout, result.stderr, result.error?.message].filter(Boolean).join("\n") };
}

it("[REQ-100.a] the Firebase backend source, Security Rules, indexes and project configuration are gone and functions/package.json no longer builds, serves or deploys functions/src", () => {
  const present = ["functions/src", "firebase.json", ".firebaserc", "firestore.rules", "storage.rules", "firestore.indexes.json"]
    .filter(path => existsSync(join(root, path)));
  const manifest = join(root, "functions", "package.json");
  const scripts: Record<string, string> = existsSync(manifest) ? JSON.parse(readFileSync(manifest, "utf8")).scripts ?? {} : {};
  const builders = Object.entries(scripts)
    .filter(([, command]) =>
      /(?:^|[\s"'=/])(?:\.\/)?src(?:\/|\s|$)/.test(command) || /\bfirebase\s+(?:deploy|serve|emulators)/.test(command))
    .map(([script, command]) => "functions/package.json " + script + ": " + command);
  expect({ present, builders }).toEqual({ present: [], builders: [] });
});

it("[REQ-101.a] no source file under apps, packages or functions imports a Firebase package or the Firebase client modules", () => {
  const offending: string[] = [];
  for (const file of sourceRoots.flatMap(source => walk(join(root, source)))) {
    for (const { specifier } of imports(readFileSync(file, "utf8"))) {
      const target = resolveBase(file, specifier);
      const bad = firebasePackage(specifier) ||
        (target !== undefined && firebaseModules.some(module => within(target, module)));
      if (bad) offending.push(name(file) + ": " + specifier);
    }
  }
  expect(offending).toEqual([]);
});

it("[REQ-101.b] packages/db exports only existing modules that import no Firebase package, and its Firebase-only exports are gone", () => {
  const folder = join(root, "packages", "db");
  const exported: Record<string, unknown> = JSON.parse(readFileSync(join(folder, "package.json"), "utf8")).exports ?? {};
  const removed = ["./client", "./documents", "./pages", "./profiles", "./publish", "./storage", "./collaborators"]
    .filter(key => Object.hasOwn(exported, key));
  const missing: string[] = [];
  const firebase: string[] = [];
  for (const [key, target] of Object.entries(exported)) {
    const file = typeof target === "string" ? resolveFile(resolve(folder, target)) : undefined;
    if (!file) {
      missing.push(key + " -> " + String(target));
      continue;
    }
    for (const { specifier } of imports(readFileSync(file, "utf8"))) {
      if (firebasePackage(specifier)) firebase.push(key + " (" + name(file) + "): " + specifier);
    }
  }
  expect({ removed, missing, firebase }).toEqual({ removed: [], missing: [], firebase: [] });
});

it("[REQ-101.c] no .env.example under apps names a FIREBASE or FIRESTORE variable", () => {
  const named = walk(join(root, "apps"), path => basename(path) === ".env.example").flatMap(file =>
    [...new Set(readFileSync(file, "utf8").match(/\b[A-Z0-9_]*(?:FIREBASE|FIRESTORE)[A-Z0-9_]*\b/g) ?? [])]
      .map(variable => name(file) + ": " + variable));
  expect(named).toEqual([]);
});

it("[REQ-102.a] no workspace package.json lists a Firebase package and pnpm-lock.yaml resolves none", () => {
  const manifests = [
    join(root, "package.json"),
    ...["apps", "packages"].flatMap(group => existsSync(join(root, group))
      ? readdirSync(join(root, group), { withFileTypes: true })
        .filter(entry => entry.isDirectory()).map(entry => join(root, group, entry.name, "package.json"))
      : []),
    join(root, "functions", "package.json"),
  ].filter(path => existsSync(path));
  const sections = ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"];
  const listed = manifests.flatMap(path => {
    const manifest = JSON.parse(readFileSync(path, "utf8"));
    return sections.flatMap(section => Object.keys(manifest[section] ?? {})
      .filter(firebasePackage).map(dependency => name(path) + " " + section + ": " + dependency));
  });
  const lockfile = join(root, "pnpm-lock.yaml");
  const resolved = existsSync(lockfile)
    ? [...new Set(readFileSync(lockfile, "utf8").split(/\r?\n/).flatMap(line => {
      const key = /^\s+['"]?((?:@firebase\/[^@'":\s]+)|firebase(?:-admin|-functions|-tools)?)(?:@[^'":\s]+)?['"]?:/.exec(line)?.[1];
      return key ? [key] : [];
    }))]
    : [];
  expect({ listed, resolved }).toEqual({ listed: [], resolved: [] });
});

it("[REQ-103.a] the dependency check rejects a Firebase import from web client, web server, mobile, packages and functions/neon files and passes the workspace", () => {
  const script = join(root, "scripts", "check-dependencies.mjs");
  expect(existsSync(script)).toBe(true);
  const cases: [string, string][] = [
    ["apps/web/app/probe/ClientProbe.tsx", '"use client"; import { getAuth } from "firebase/auth"; export const probe = getAuth;'],
    ["apps/web/lib/server/server-probe.ts", 'import { getAuth } from "firebase-admin/auth"; export const probe = getAuth;'],
    ["apps/mobile/lib/mobile-probe.ts", 'import { getFirestore } from "firebase/firestore"; export const probe = getFirestore;'],
    ["packages/db/src/package-probe.ts", 'import { getFirestore } from "firebase/firestore"; export const probe = getFirestore;'],
    ["functions/neon/neon-probe.ts", 'import { getAuth } from "firebase-admin/auth"; export const probe = getAuth;'],
  ];
  const accepted: string[] = [];
  for (const [file, content] of cases) {
    const fixtureRoot = mkdtempSync(join(tmpdir(), "manifest-feat025-"));
    try {
      for (const dir of sourceRoots) mkdirSync(join(fixtureRoot, dir), { recursive: true });
      mkdirSync(dirname(join(fixtureRoot, file)), { recursive: true });
      writeFileSync(join(fixtureRoot, file), content);
      const result = runNode(root, [script, fixtureRoot]);
      if (result.status === 0 || !result.output.includes(basename(file))) {
        accepted.push(file + " (exit " + result.status + "): " + result.output.trim().slice(0, 300));
      }
    } finally {
      rmSync(fixtureRoot, { recursive: true, force: true });
    }
  }
  const workspace = runNode(root, [script, root], 120_000);
  expect({ accepted, workspace: workspace.status }, workspace.output).toEqual({ accepted: [], workspace: 0 });
}, 300_000);

it("[REQ-104.a] no acceptance or unit test imports a Firebase package or functions/src, and acceptance suites do not use the Firebase Auth emulator", () => {
  const testFiles = ["acceptance", "unit"].flatMap(group => walk(join(root, "tests", group))).filter(file => file !== self);
  const offending: string[] = [];
  for (const file of testFiles) {
    for (const { specifier } of imports(readFileSync(file, "utf8"))) {
      const target = resolveBase(file, specifier);
      if (firebasePackage(specifier) || (target !== undefined && within(target, "functions/src"))) {
        offending.push(name(file) + ": " + specifier);
      }
    }
  }
  const emulator = new RegExp(["FIREBASE", "AUTH", "EMULATOR", "HOST"].join("_") + "|" + "identity" + "toolkit");
  const usesEmulator = testFiles
    .filter(file => within(file, "tests/acceptance") && emulator.test(readFileSync(file, "utf8")))
    .map(name);
  expect({ offending, usesEmulator }).toEqual({ offending: [], usesEmulator: [] });
});

it("[EC-1] the web build, both app typechecks and check:architecture pass with no Firebase variables and no editor API", () => {
  const web = join(root, "apps", "web");
  const mobile = join(root, "apps", "mobile");
  const env: NodeJS.ProcessEnv = { ...process.env, CI: "1", NEXT_TELEMETRY_DISABLED: "1" };
  for (const key of Object.keys(env)) {
    if (/FIREBASE|FIRESTORE|GCLOUD|NEON_EDITOR/i.test(key)) delete env[key];
  }
  const next = createRequire(join(web, "package.json")).resolve("next/dist/bin/next");
  const tsc = createRequire(join(root, "package.json")).resolve("typescript/bin/tsc");
  const failed: string[] = [];
  for (const [label, cwd, args, timeout] of [
    ["web production build", web, [next, "build"], 300_000],
    ["web typecheck", web, [tsc, "--noEmit"], 90_000],
    ["mobile typecheck", mobile, [tsc, "--noEmit"], 90_000],
  ] as const) {
    const result = runNode(cwd, [...args], timeout, env);
    if (result.status !== 0) failed.push(label + " (exit " + result.status + "):\n" + result.output.slice(-2000));
  }
  const architecture = spawnSync("pnpm", ["check:architecture"], {
    cwd: root, env, timeout: 120_000, shell: true, encoding: "utf8", windowsHide: true, maxBuffer: 16 * 1024 * 1024,
  });
  if (architecture.status !== 0) {
    failed.push("pnpm check:architecture (exit " + architecture.status + "):\n" +
      [architecture.stdout, architecture.stderr, architecture.error?.message].filter(Boolean).join("\n").slice(-2000));
  }
  expect(failed).toEqual([]);
}, 600_000);

it("[EC-2] the Publication type in the web editor components and DbError come from modules that import no Firebase package", () => {
  const components = ["ContentStateToggle", "PublishModal", "SchedulePublishButton"]
    .map(component => join(root, "apps", "web", "components", "editor", component + ".tsx"));
  const uses: { file: string; specifier: string }[] = [];
  for (const file of components.filter(path => existsSync(path))) {
    for (const { specifier, clause } of imports(readFileSync(file, "utf8"))) {
      if (/\bPublication\b/.test(clause)) uses.push({ file, specifier });
    }
  }
  for (const file of sourceRoots.flatMap(source => walk(join(root, source)))) {
    for (const { specifier, clause } of imports(readFileSync(file, "utf8"))) {
      if (/\bDbError\b/.test(clause)) uses.push({ file, specifier });
    }
  }
  expect(uses.length).toBeGreaterThan(0);

  const firebaseIn = (file: string) =>
    imports(readFileSync(file, "utf8")).map(({ specifier }) => specifier).filter(firebasePackage);
  const offending = new Set<string>();
  for (const { file, specifier } of uses) {
    const target = resolveFile(resolveBase(file, specifier));
    const from = name(file) + ": " + specifier;
    if (!target) {
      offending.add(from + " (unresolved or not a workspace module)");
      continue;
    }
    for (const bad of firebaseIn(target)) offending.add(from + " -> " + name(target) + " imports " + bad);
    for (const { specifier: next } of imports(readFileSync(target, "utf8"))) {
      const nested = resolveFile(resolveBase(target, next));
      if (!nested) continue;
      for (const bad of firebaseIn(nested)) offending.add(from + " -> " + name(target) + " -> " + name(nested) + " imports " + bad);
    }
  }
  expect([...offending]).toEqual([]);
});
