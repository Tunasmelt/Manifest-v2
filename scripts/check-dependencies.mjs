import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import ts from "typescript";
import policy from "../.dependency-cruiser.cjs";
import { localTarget, location, workspaceSources } from "./source-files.mjs";

const root = resolve(process.argv[2] ?? ".");
const sources = workspaceSources(root);
const files = new Map();
const problems = new Set();
const packageAt = path => /^packages\/([^/]+)/.exec(path ?? "")?.[1];
const appAt = path => /^apps\/([^/]+)/.exec(path ?? "")?.[1];
const admin = specifier => /^firebase-admin(?:\/|$)/.test(specifier);

function modulePath(file, specifier) {
  const direct = localTarget(root, file, specifier);
  if (direct !== null) return { base: direct, importedPackage: packageAt(direct) };
  const [, name, subpath] = /^@manifest\/([^/]+)(?:\/(.+))?$/.exec(specifier) ?? [];
  if (!name) return {};
  const folder = "packages/" + name;
  const manifest = resolve(root, folder, "package.json");
  const exports = existsSync(manifest) ? JSON.parse(readFileSync(manifest, "utf8")).exports : undefined;
  const target = typeof exports === "string" ? exports : exports?.[subpath ? "./" + subpath : "."];
  return {
    base: typeof target === "string" ? folder + "/" + target.replace(/^\.\//, "") : folder + "/src/" + (subpath ?? "index"),
    importedPackage: name,
  };
}

function resolveSource(base) {
  if (!base) return undefined;
  const stem = base.replace(/\.(?:jsx?|mjs|cjs)$/, "");
  return [base, ...[".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs"].flatMap(extension => [
    stem + extension, stem + "/index" + extension,
  ])].find(path => sources.has(path));
}

function collect(file) {
  const imports = [];
  function add(node, literal, typeOnly = false) {
    if (!literal || !ts.isStringLiteralLike(literal)) return;
    const specifier = literal.text;
    const { base, importedPackage } = modulePath(file.fileName, specifier);
    imports.push({ origin: location(file, node), specifier, base, importedPackage, typeOnly, target: resolveSource(base) });
  }
  function walk(node) {
    if (ts.isImportDeclaration(node)) {
      const clause = node.importClause;
      const named = clause?.namedBindings;
      const typeOnly = clause?.isTypeOnly || (!clause?.name && named && ts.isNamedImports(named)
        && named.elements.length > 0 && named.elements.every(item => item.isTypeOnly));
      add(node, node.moduleSpecifier, Boolean(typeOnly));
    } else if (ts.isExportDeclaration(node)) {
      const exports = node.exportClause;
      const typeOnly = node.isTypeOnly || (exports && ts.isNamedExports(exports)
        && exports.elements.length > 0 && exports.elements.every(item => item.isTypeOnly));
      add(node, node.moduleSpecifier, Boolean(typeOnly));
    } else if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)) {
      add(node, node.moduleReference.expression, node.isTypeOnly);
    } else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) {
      add(node, node.argument.literal, true);
    } else if (ts.isCallExpression(node) &&
      (node.expression.kind === ts.SyntaxKind.ImportKeyword || (ts.isIdentifier(node.expression) && node.expression.text === "require"))) {
      add(node, node.arguments[0]);
    }
    ts.forEachChild(node, walk);
  }
  walk(file);
  const directives = new Set();
  for (const statement of file.statements) {
    if (!ts.isExpressionStatement(statement) || !ts.isStringLiteral(statement.expression)) break;
    directives.add(statement.expression.text);
  }
  return { imports, client: directives.has("use client"), server: directives.has("use server") };
}

for (const [path, file] of sources) files.set(path, collect(file));
for (const [path, file] of files) {
  const fromPackage = packageAt(path);
  const fromApp = appAt(path);
  const trusted = path.startsWith("functions/") || (!file.client && (policy.webServerOnly.test(path)
    || (fromApp === "web" && file.server)));
  for (const { origin, specifier, base, importedPackage } of file.imports) {
    const toApp = appAt(base);
    if ((toApp && (fromPackage || (fromApp && fromApp !== toApp) || path.startsWith("functions/")))
      || (fromPackage && base?.startsWith("functions/"))
      || (fromPackage && importedPackage && importedPackage !== fromPackage &&
        !policy.packageImports[fromPackage]?.includes(importedPackage))) {
      problems.add(origin + " disallowed workspace import " + specifier);
    }
    if (fromPackage === "core" && !base && !importedPackage && specifier !== "zod") {
      problems.add(origin + " core may only use zod and its own modules: " + specifier);
    }
    if (admin(specifier) && !trusted) problems.add(origin + " Firebase Admin is server-only: " + specifier);
  }
}

const visited = new Set();
function checkClient(path) {
  if (visited.has(path)) return;
  visited.add(path);
  const file = files.get(path);
  for (const { origin, specifier, base, target, typeOnly } of file?.imports ?? []) {
    if (typeOnly) continue;
    const next = files.get(target);
    if (next?.server && !next.client && appAt(target) === "web") continue;
    if (admin(specifier) || base?.startsWith("functions/") || (base && policy.webServerOnly.test(target ?? base))) {
      problems.add(origin + " client code reaches server-only code: " + specifier);
    } else if (target) {
      checkClient(target);
    }
  }
}
for (const [path, file] of files) {
  if (path.startsWith("apps/mobile/") || file.client) checkClient(path);
}

if (problems.size) {
  console.error([...problems].sort().join("\n"));
  process.exitCode = 1;
} else {
  console.log("Workspace dependency boundaries passed.");
}
