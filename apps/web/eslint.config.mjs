import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = [
  ...nextVitals,
  ...nextTs,
  {
    ignores: [".next/**", "node_modules/**", "next-env.d.ts"],
  },
  {
    // eslint-config-next bundles eslint-plugin-react-hooks' React Compiler
    // readiness rules as hard errors — but this project doesn't enable the
    // React Compiler (no reactCompiler in next.config.ts), and these rules
    // flag long-standing, intentional patterns throughout the app (syncing
    // refs during render, one-time setState in a mount effect, building an
    // id from Date.now() in an event handler). Downgraded to warnings rather
    // than silently disabling the whole react-hooks rule set — revisit for
    // real if/when the Compiler is actually adopted.
    // Mirrors the same override in apps/mobile/eslint.config.js.
    rules: {
      "react-hooks/refs":                        "warn",
      "react-hooks/set-state-in-effect":         "warn",
      "react-hooks/purity":                      "warn",
      "react-hooks/immutability":                "warn",
      "react-hooks/preserve-manual-memoization": "warn",
    },
  },
];

export default eslintConfig;
