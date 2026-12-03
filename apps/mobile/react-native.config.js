const { dependency } = require("expo/react-native.config.js");

// Let Node load Expo's native config from its real package path under pnpm.
module.exports = { dependencies: { expo: dependency } };
