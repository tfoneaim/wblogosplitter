import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    // Test against the library's source, so a stale dist/ can never hide a change.
    alias: {
      "@wingbackcloud/logo-splitter": fileURLToPath(
        new URL("../logo-splitter/src/index.ts", import.meta.url),
      ),
    },
  },
  test: {
    include: ["test/**/*.test.ts"],
    environment: "node",
    testTimeout: 20_000,
  },
});
