import { defineConfig, devices } from "@playwright/test";

const database = process.env.E2E_DATABASE_URL ?? "postgresql://space:space@localhost:5432/space_social_e2e";
const PORT = 3100;
process.env.E2E_DATABASE_URL = database;
export default defineConfig({
  testDir: "tests/e2e", globalSetup: "./tests/e2e/setup.ts", timeout: 90_000, expect: { timeout: 10_000 }, workers: 2, fullyParallel: true, forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: { baseURL: `http://localhost:${PORT}`, locale: "en-GB", timezoneId: "Africa/Abidjan", actionTimeout: 8_000, navigationTimeout: 15_000, trace: "retain-on-failure", screenshot: "only-on-failure" },
  projects: [
    { name: "computer", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 } } },
    { name: "phone", use: { ...devices["Pixel 7"] } },
  ],
  // Uses the built site: run `npm run build` first.
  webServer: {
    command: "npm start", url: `http://localhost:${PORT}/api/health`, timeout: 60_000, reuseExistingServer: !process.env.CI,
    env: {
      PORT: String(PORT), APP_ENV: "test", APP_URL: `http://localhost:${PORT}`, DATABASE_URL: database, AUTH_SECRET: "a".repeat(64), ENCRYPTION_KEY: "b".repeat(64), CRON_SECRET: "c".repeat(32),
      PAYMENT_PROVIDERS: "test", EMAIL_PROVIDER: "log", STORAGE_PROVIDER: "local", STORAGE_LOCAL_DIR: "./.storage-test", AI_PROVIDER: "rules", MENTOR_REVIEW_REQUIRED: "true",
      // Set LIVEKIT_URL (see docs/testing.md) to run room.spec.ts against a local video server. All other tests run without it.
      ...(process.env.LIVEKIT_URL ? { MEETING_PROVIDER: "livekit", LIVEKIT_URL: process.env.LIVEKIT_URL, LIVEKIT_API_KEY: process.env.LIVEKIT_API_KEY ?? "devkey", LIVEKIT_API_SECRET: process.env.LIVEKIT_API_SECRET ?? "secret" } : {}),
    },
  },
});
