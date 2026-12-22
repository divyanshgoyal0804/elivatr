import { defineConfig, devices } from "@playwright/test";

const port = Number(process.env.PORT ?? 3100);

export default defineConfig({
  testDir: "tests/e2e",
  globalSetup: "./tests/e2e/global-setup.ts",
  fullyParallel: true,
  expect: { timeout: 10_000 },
  timeout: 60_000, // image optimizer + SSR are CPU-bound; 30s flakes on loaded machines
  reporter: [["list"]],
  use: { baseURL: `http://localhost:${port}`, trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    // The tagged data cache (unstable_cache) is persisted under <dist>/cache/fetch-cache and outlives the server: after the
    // DB is recreated it would serve the previous run's post list (old media ids -> 404). Start every run with it empty.
    command: `npm run build && rm -rf "${process.env.NEXT_DIST_DIR || ".next"}/cache/fetch-cache" && npx next start -p ${port}`,
    // Tests always run against the isolated elivatr_test database.
    env: {
      DATABASE_URL: process.env.E2E_DATABASE_URL ?? "postgres://elivatr:elivatr@localhost:5433/elivatr_test",
      ...(process.env.NEXT_DIST_DIR ? { NEXT_DIST_DIR: process.env.NEXT_DIST_DIR } : {}),
      // pinned: a developer's .env.local may raise these, and the over-limit upload tests assume the documented defaults
      UPLOAD_MAX_IMAGE_MB: "20",
      UPLOAD_MAX_VIDEO_MB: "500",
      UV_THREADPOOL_SIZE: "16", // sharp conversions otherwise starve fs reads and stall page responses
      E2E_DISABLE_AUTH_RATE_LIMIT: "1",
      BETTER_AUTH_URL: `http://localhost:${port}`,
      SITE_URL: `http://localhost:${port}`,
      // Forms: contact mail lands in Mailpit; CAREER_TO deliberately unset to cover the honest-failure state.
      CONTACT_TO: "test-sink@example.test",
      CAREER_TO: "",
      FORM_SECRET: "e2e-form-secret-0123456789abcdef",
      FORM_MIN_FILL_MS: "7000", // wide window: the too-fast test submits instantly, valid submits wait 7.3 s (see forms.spec.ts)
    },
    // Readiness probe must not touch the DB: webServer starts before globalSetup migrates/seeds it.
    url: `http://localhost:${port}/privacy-policy/`,
    reuseExistingServer: !process.env.CI,
    timeout: 240_000,
  },
});
