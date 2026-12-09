import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve, join } from "node:path";
import { expect, it } from "vitest";

it("rejects Firebase imports from trusted server files", () => {
  const root = mkdtempSync(join(tmpdir(), "manifest-no-firebase-"));
  try {
    for (const folder of ["apps", "packages", "functions/neon"]) mkdirSync(join(root, folder), { recursive: true });
    const forbiddenModule = ["firebase-admin", "auth"].join("/");
    const fixture = `import { getAuth } from ${JSON.stringify(forbiddenModule)}; export const probe = getAuth;`;
    writeFileSync(join(root, "functions/neon/probe.ts"), fixture);
    const result = spawnSync(process.execPath, [resolve("scripts/check-dependencies.mjs"), root], { encoding: "utf8" });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("probe.ts");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
