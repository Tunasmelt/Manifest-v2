import { createRequire } from "node:module";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { expect, it } from "vitest";

const mobile = createRequire(resolve("apps/mobile/package.json"));
const expo = createRequire(mobile.resolve("expo/package.json"));

it("Metro reads image dimensions with the patched image decoder", () => {
  const config = createRequire(expo.resolve("@expo/metro-config/package.json"));
  const metro = createRequire(config.resolve("metro/package.json"));
  const assets = metro("./src/Assets.js");
  const png = readFileSync(resolve("tests/acceptance/fixtures/pixel.png"));
  expect(assets.getAssetSize("png", png, "pixel.png")).toEqual({ width: 2, height: 3 });
});

it("Metro loads image metadata from a file for native asset export", async () => {
  const config = createRequire(expo.resolve("@expo/metro-config/package.json"));
  const metro = createRequire(config.resolve("metro/package.json"));
  const assets = metro("./src/Assets.js");
  const data = await assets.getAssetData(resolve("tests/acceptance/fixtures/pixel.png"), "pixel.png", [], null, "/assets");
  expect({ width: data.width, height: data.height, scales: data.scales }).toEqual({ width: 2, height: 3, scales: [1] });
});

it("Expo linking decodes escaped query values with the patched URI decoder", () => {
  const linking = createRequire(mobile.resolve("expo-linking/package.json"));
  const query = linking("query-string");
  expect(query.parse("title=one%20two&tag=a%2Fb")).toMatchObject({ title: "one two", tag: "a/b" });
});

it.each([2, 3])("legacy rimraf %i preserves callback and sync glob cleanup", version => {
  const cli = createRequire(expo.resolve("@expo/cli"));
  const launcher = createRequire(cli.resolve("chromium-edge-launcher/package.json"));
  const native = createRequire(mobile.resolve("react-native/package.json"));
  const codegen = createRequire(native.resolve("@react-native/codegen/package.json"));
  const temp = createRequire(codegen.resolve("temp/package.json"));
  const entry = (version === 2 ? temp : launcher).resolve("rimraf");
  const directory = mkdtempSync(join(tmpdir(), "manifest-ci-cleanup-"));
  // Both the glob operation and recursive cleanup are confined to this fixture.
  expect(dirname(resolve(directory))).toBe(resolve(tmpdir()));
  try {
    const matched = join(directory, "remove.tmp");
    const kept = join(directory, "keep.txt");
    writeFileSync(matched, "remove");
    writeFileSync(kept, "keep");
    const child = spawnSync(process.execPath, ["-e", "require(process.argv[1])(process.argv[2], error => { if (error) throw error; });", entry, join(directory, "*.tmp")], { encoding: "utf8", timeout: 5000 });
    expect(child.status, child.stderr).toBe(0);
    expect(existsSync(matched)).toBe(false);
    expect(existsSync(kept)).toBe(true);
    writeFileSync(matched, "remove again");
    mobile(entry).sync(join(directory, "*.tmp"));
    expect(existsSync(matched)).toBe(false);
    expect(existsSync(kept)).toBe(true);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
