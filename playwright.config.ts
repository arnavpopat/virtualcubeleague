import { defineConfig, devices } from "@playwright/test";
import { loadEnvConfig } from "@next/env";

// Tests that talk to Supabase (auth.spec.ts) read keys from .env.local, like the app does.
loadEnvConfig(process.cwd());

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  retries: process.env.CI ? 2 : 0,
  use: {
    // Own port and build dir (.next-e2e), so tests never reuse or break the dev server on 3100.
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3200",
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        // Real GPU in headless mode for the perf test (docs/CUBE_ENGINE.md § 9).
        launchOptions: { args: ["--enable-gpu", "--ignore-gpu-blocklist", "--use-angle=metal"] },
      },
    },
  ],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: "pnpm exec next dev -p 3200",
        url: "http://localhost:3200",
        env: { NEXT_DIST_DIR: ".next-e2e" },
        reuseExistingServer: true,
      },
});
