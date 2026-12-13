import { copyFile, mkdtemp, readdir, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const { build } = createRequire(join(root, "functions/package.json"))("esbuild");
let migrationModule;

export async function migrateReview(pool, branch) {
  if (!branch || typeof branch.id !== "string" || !branch.id.trim()
    || branch.isDefault !== false || branch.name !== "review-feat-032") {
    throw new Error("Review migrations require the identified non-default review-feat-032 branch.");
  }
  // Bundle the existing TypeScript helper; do not maintain a second migration protocol.
  migrationModule ??= build({
    entryPoints: [join(root, "packages/db/src/sql/migrate.ts")],
    bundle: true, platform: "node", format: "esm", target: "node22", write: false,
  }).then(({ outputFiles }) => import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString("base64")}`));
  const { applyMigrations } = await migrationModule;
  const directory = await mkdtemp(join(tmpdir(), "manifest-review-migrations-"));
  try {
    for (const source of ["functions/neon/migrations", "functions/neon"]) {
      for (const name of (await readdir(join(root, source))).filter(name => name.endsWith(".sql"))) {
        await copyFile(join(root, source, name), join(directory, name));
      }
    }
    return await applyMigrations(pool, directory);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
