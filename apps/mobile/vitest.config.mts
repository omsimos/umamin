import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Unit tests cover the pure modules in src/lib (API envelope, error mapping,
// deep-link paths, push payload routing). React Native components need a
// native runtime, so they are checked on a device, not here.
export default defineConfig({
  // React Native's dev flag, which Metro defines. Tests run as a release
  // build would.
  define: { __DEV__: "false" },
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    environment: "node",
    globals: false,
    include: ["src/**/*.test.ts"],
  },
});
