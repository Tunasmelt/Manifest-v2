const { getDefaultConfig } = require("expo/metro-config");
const { withNativeWind } = require("nativewind/metro");

const config = getDefaultConfig(__dirname);
// Workspace libraries use package exports for public entry points.
config.resolver.unstable_enablePackageExports = true;
// Hash modules when imported; eagerly hashing the shared pnpm store stalls Windows builds.
config.watcher.unstable_lazySha1 = true;

module.exports = withNativeWind(config, {
  input: "./global.css",
  configPath: "./tailwind.config.ts",
  disableTypeScriptGeneration: true,
});
