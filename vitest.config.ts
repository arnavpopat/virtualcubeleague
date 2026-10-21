import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: {
    alias: { "@": path.resolve(__dirname, "src") },
  },
  test: {
    include: ["tests/**/*.test.ts"],
    exclude: ["tests/e2e/**", "node_modules/**"],
    environment: "node",
    passWithNoTests: true,
    coverage: {
      provider: "v8",
      include: ["src/engine/**"],
      // src/engine is the trust boundary (CLAUDE.md): keep it fully covered.
      thresholds: { lines: 100, functions: 100, branches: 100, statements: 100 },
    },
  },
});
