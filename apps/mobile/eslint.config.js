const expoConfig = require("eslint-config-expo/flat");

module.exports = [
  ...expoConfig,
  {
    ignores: ["dist/**"],
  },
  {
    // These React Compiler-era rules flag existing, intentional patterns used
    // throughout the editor/reader screens (syncing refs during render,
    // one-time setState in a mount effect). Downgraded to warnings rather
    // than silently disabling the whole react-hooks rule set — revisit as a
    // dedicated refactor, not as a side effect of turning lint on.
    rules: {
      "react-hooks/refs":              "warn",
      "react-hooks/set-state-in-effect": "warn",
    },
  },
];
