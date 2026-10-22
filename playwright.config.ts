import { defineConfig, devices } from "@playwright/test";
import { loadEnvConfig } from "@next/env";

import { readFileSync } from "node:fs";

// Tests that talk to Supabase read keys from .env.local (the dev project), like the app does.
// Smoke-testing production (E2E_BASE_URL=https://virtualcubeleague.com) needs production's
// keys instead, or test users land in dev while the site reads prod: set
// E2E_ENV_FILE=.env.prod.local.
if (process.env.E2E_ENV_FILE) {
  for (const line of readFileSync(process.env.E2E_ENV_FILE, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
} else {
  loadEnvConfig(process.cwd());
}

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
