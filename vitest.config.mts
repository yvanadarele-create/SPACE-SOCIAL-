import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  test: {
    include: ["tests/{unit,integration}/**/*.test.ts"], globalSetup: "tests/integration/setup.ts", fileParallelism: false, testTimeout: 20_000, server: { deps: { inline: ["next-intl"] } },
    env: {
      APP_ENV: "test", APP_URL: "http://localhost:3000", DATABASE_URL: process.env.TEST_DATABASE_URL ?? "postgresql://space:space@localhost:5432/space_social_test",
      AUTH_SECRET: "a".repeat(64), ENCRYPTION_KEY: "b".repeat(64), CRON_SECRET: "c".repeat(32), PLATFORM_FEE_BPS: "1500", MENTOR_REVIEW_REQUIRED: "true",
      PAYMENT_PROVIDERS: "test,paystack,stripe", PAYSTACK_SECRET_KEY: "sk_unused", PAYSTACK_WEBHOOK_SECRET: "paystack-test-secret", STRIPE_SECRET_KEY: "sk_unused", STRIPE_WEBHOOK_SECRET: "stripe-test-secret",
      EMAIL_PROVIDER: "log", STORAGE_PROVIDER: "local", STORAGE_LOCAL_DIR: "./.storage-test", AI_PROVIDER: "rules",
    },
  },
});
