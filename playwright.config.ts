import { defineConfig, devices } from "@playwright/test";

const port = Number(process.env.PORT ?? 3100);

export default defineConfig({
  testDir: "tests/e2e",
  globalSetup: "./tests/e2e/global-setup.ts",
  fullyParallel: true,
  reporter: [["list"]],
  use: { baseURL: `http://localhost:${port}`, trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: `npm run build && npx next start -p ${port}`,
    // Tests always run against the isolated elivatr_test database.
    env: {
      DATABASE_URL: process.env.E2E_DATABASE_URL ?? "postgres://elivatr:elivatr@localhost:5433/elivatr_test",
      BETTER_AUTH_URL: `http://localhost:${port}`,
      SITE_URL: `http://localhost:${port}`,
      // Forms: contact mail lands in Mailpit; CAREER_TO deliberately unset to cover the honest-failure state.
      CONTACT_TO: "test-sink@example.test",
      CAREER_TO: "",
      FORM_SECRET: "e2e-form-secret-0123456789abcdef",
    },
    url: `http://localhost:${port}`,
    reuseExistingServer: !process.env.CI,
    timeout: 240_000,
  },
});
