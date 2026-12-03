const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);
// The workspace libraries and Firebase use package exports for public entry points.
config.resolver.unstable_enablePackageExports = true;

module.exports = config;
