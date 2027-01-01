import { execSync } from "node:child_process";

/** Prepares the browser-test database. Each test creates its own people, so it is not emptied. */
export default function setup() {
  const url = process.env.E2E_DATABASE_URL!;
  if (!/e2e|test/.test(new URL(url).pathname)) throw new Error("E2E_DATABASE_URL must name a database that contains \"e2e\" or \"test\".");
  const env = { ...process.env, DATABASE_URL: url, APP_ENV: "test", AUTH_SECRET: "a".repeat(64), ENCRYPTION_KEY: "b".repeat(64), CRON_SECRET: "c".repeat(32) };
  execSync("npm run db:migrate && npm run db:seed", { env, stdio: "pipe" });
}
