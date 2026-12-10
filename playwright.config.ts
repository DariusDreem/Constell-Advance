import { defineConfig, devices } from "@playwright/test";

/*
 * End-to-end tests (e2e/): the real site, built for production and started on
 * this machine, driven in Chromium the way a visitor would. The Supabase
 * settings are emptied for the build and the server, so the site runs in demo
 * mode even where a .env.local exists: nothing is read from or written to a
 * database. Run with `npm run test:e2e`; HTML report in playwright-report/.
 */

const PORT = 3200;
const baseURL = `http://localhost:${PORT}`;
const CI = Boolean(process.env.CI);

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: CI,
  // One retry in CI: a test that only passes on retry is reported as « flaky ».
  retries: CI ? 1 : 0,
  workers: CI ? 2 : undefined,
  reporter: [[CI ? "github" : "list"], ["html", { open: "never" }]],
  use: {
    baseURL,
    locale: "fr-FR",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: `npm run build && npm run start -- --port ${PORT}`,
    url: baseURL,
    timeout: 300_000,
    reuseExistingServer: !CI,
    // An empty variable wins over the .env files (@next/env never overrides a defined one).
    env: {
      NEXT_PUBLIC_SUPABASE_URL: "",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "",
    },
  },
});
