module.exports = function (api) {
  api.cache(true);
  return {
    // Expo supplies the Reanimated 3 transform and NativeWind supplies the JSX runtime.
    presets: [["babel-preset-expo", { jsxImportSource: "nativewind" }]],
  };
};
