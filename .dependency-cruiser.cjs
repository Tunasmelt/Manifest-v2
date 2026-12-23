// Workspace policy consumed by scripts/check-dependencies.mjs.
module.exports = {
  packageImports: {
    config: [],
    core: [],
    types: ["core"],
    db: ["core", "types"],
    ui: ["config"],
    editor: ["core", "types"],
  },
  webServerOnly: /^apps\/web\/(?:lib\/(?:server|actions)\/|app\/.+\/route\.[cm]?[jt]sx?$|middleware\.[cm]?[jt]sx?$)/,
};
