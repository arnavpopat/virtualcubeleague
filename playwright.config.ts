import { defineConfig, devices } from "@playwright/test";
import { loadEnvConfig } from "@next/env";

// Tests that talk to Supabase (auth.spec.ts) read keys from .env.local, like the app does.
loadEnvConfig(process.cwd());

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  // One worker: every test drives several browsers against one `next dev`; two workers on a
  // busy machine produced timing flakes in unrelated tests. Slower (~5 min), but trustworthy.
  workers: 1,
  retries: process.env.CI ? 2 : 0,
  // e2e runs against `next dev`, which compiles each route on first hit; under two
  // workers that can exceed the 5s default (seen: server actions, room join).
  expect: { timeout: 15_000 },
  use: {
    // Own port and build dir (.next-e2e), so tests never reuse or break the dev server on 3100.
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3200",
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "chromium",
      testIgnore: /perf\.spec\.ts/,
      use: { ...devices["Desktop Chrome"] },
    },
    {
      // Frame-time budgets need a quiet machine: run after every other test has finished.
      name: "perf",
      testMatch: /perf\.spec\.ts/,
      dependencies: ["chromium"],
      use: {
        ...devices["Desktop Chrome"],
        // Real GPU in headless mode (docs/CUBE_ENGINE.md § 9).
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
