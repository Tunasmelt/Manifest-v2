import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import ts from "typescript";

const excluded = new Set(["node_modules", ".git", ".next", ".expo", ".turbo", "coverage", "build", "dist", "out", "__tests__"]);
const source = /\.[cm]?[jt]sx?$/;
const nonRuntime = /\.(?:d|test|spec|stories)\.[cm]?[jt]sx?$/;

export function workspaceSources(root) {
  const files = new Map();
  function visit(directory) {
    for (const item of readdirSync(join(root, directory), { withFileTypes: true })) {
      const path = join(directory, item.name).replaceAll("\\", "/");
      if (item.isDirectory() && !excluded.has(item.name) && path !== "functions/lib") visit(path);
      else if (item.isFile() && source.test(path) && !nonRuntime.test(path)) {
        files.set(path, ts.createSourceFile(path, readFileSync(join(root, path), "utf8"), ts.ScriptTarget.Latest, true));
      }
    }
  }
  for (const folder of ["apps", "packages", "functions"]) visit(folder);
  return files;
}

export function location(file, node) {
  return file.fileName + ":" + (file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1);
}

export function localTarget(root, path, specifier) {
  const app = /^(apps\/[^/]+)\//.exec(path)?.[1];
  if (specifier.startsWith("@/") && app) return app + "/" + specifier.slice(2);
  return specifier.startsWith(".")
    ? relative(root, resolve(root, path, "..", specifier)).replaceAll("\\", "/")
    : null;
}
