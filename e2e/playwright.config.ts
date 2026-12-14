import { defineConfig, devices } from "@playwright/test";

/**
 * Organizy end-to-end tests. They run against the SANDBOX only
 * (scripts/sandbox.py, http://localhost:3100, fake data), never port 3000.
 * Phone first: every spec runs on the "phone" project; specs tagged
 * @desktop also run at 1440x900.
 */
const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:3100";
if (/:3000\b/.test(baseURL)) {
  throw new Error("Port 3000 is the real app. E2E tests run on the sandbox (3100).");
}

export default defineConfig({
  testDir: "./tests",
  globalSetup: "./global-setup.ts",
  fullyParallel: false, // one shared sandbox: keep runs predictable
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI
    ? [["list"], ["html", { open: "never" }]]
    : [["list"], ["html", { open: "never" }]],
  use: {
    baseURL,
    storageState: ".auth/state.json",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    locale: "en-GB",
    timezoneId: "Africa/Algiers",
  },
  projects: [
    {
      name: "phone",
      use: {
        ...devices["Pixel 7"],
        viewport: { width: 412, height: 915 },
        browserName: "chromium",
      },
    },
    {
      name: "desktop",
      grep: /@desktop/,
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } },
    },
  ],
});
