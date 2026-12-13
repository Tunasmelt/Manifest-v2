import { cp, mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const { build } = createRequire(join(root, "functions/package.json"))("esbuild");

/** The exact directory archives deployed by neon.ts, with no workspace dependencies. */
export async function buildFunctions(outputDirectory) {
  for (const [slug, entry] of [["profile", "api-entry.ts"], ["editor", "index.ts"], ["publish", "publish-entry.ts"]]) {
    const directory = join(outputDirectory, slug);
    await mkdir(directory, { recursive: true });
    await build({
      entryPoints: [join(root, "functions/neon", entry)],
      outfile: join(directory, "index.mjs"),
      bundle: true,
      platform: "node",
      target: "node24",
      format: "esm",
      banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
      logLevel: "silent",
    });
  }
  await cp(join(root, "functions/neon/migrations"), join(outputDirectory, "profile/migrations"), { recursive: true });
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await buildFunctions(join(root, "functions/lib"));
}
