const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);

// zod's root export re-exports every locale as `z.locales`, about 270 KB of
// the bundle and 60-odd modules run at startup. Nothing reads `z.locales`:
// zod imports its English messages directly. So the locale index resolves to
// that English module alone. Using another locale means removing this.
const ZOD_LOCALE_INDEX = "../locales/index.js";
const ZOD_INTERNALS = /[\\/]zod[\\/]v4[\\/](?:classic|core)[\\/][^\\/]+$/;

config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (
    moduleName === ZOD_LOCALE_INDEX &&
    ZOD_INTERNALS.test(context.originModulePath)
  ) {
    return context.resolveRequest(context, "../locales/en.js", platform);
  }
  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
