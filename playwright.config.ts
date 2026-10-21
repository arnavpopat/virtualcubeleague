import { defineConfig, devices } from "@playwright/test";
import { loadEnvConfig } from "@next/env";

// Tests that talk to Supabase (auth.spec.ts) read keys from .env.local, like the app does.
loadEnvConfig(process.cwd());

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  retries: process.env.CI ? 2 : 0,
  use: {
    // 3100, not 3000: another local app may own 3000, and reuseExistingServer would test it instead.
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3100",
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
    : { command: "pnpm exec next dev -p 3100", url: "http://localhost:3100", reuseExistingServer: true },
});
