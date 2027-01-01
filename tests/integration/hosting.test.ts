import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { GET, POST } from "@/app/api/cron/route";
import { runJobsIfDue } from "@/server/jobs";

beforeEach(async () => { await db.delete(schema.rateLimits).where(eq(schema.rateLimits.key, "jobs:run")); });
afterEach(() => vi.unstubAllEnvs());

it("runs the jobs once in 15 minutes, however many pages are opened", async () => {
  const t = Date.now();
  expect(await runJobsIfDue(t)).toBe(true);
  expect(await runJobsIfDue(t + 1000)).toBe(false);
  expect(await runJobsIfDue(t + 120_000)).toBe(false);
  await db.update(schema.rateLimits).set({ resetAt: new Date(Date.now() - 1000) }).where(eq(schema.rateLimits.key, "jobs:run"));
  expect(await runJobsIfDue(t + 240_000)).toBe(true);
});
it("lets the scheduler in by GET or POST, with the secret only", async () => {
  const call = (method: string, secret?: string) => (method === "GET" ? GET : POST)(new Request("http://x/api/cron", { method, headers: secret ? { authorization: `Bearer ${secret}` } : {} }));
  for (const m of ["GET", "POST"]) {
    expect((await call(m)).status).toBe(401);
    expect((await call(m, "wrong")).status).toBe(401);
    expect((await call(m, process.env.CRON_SECRET)).status).toBe(200);
  }
});
it("finds its own address on Vercel, and refuses a disk that is not kept", async () => {
  vi.stubEnv("VERCEL", "1"); vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "space.example"); vi.stubEnv("APP_URL", ""); vi.stubEnv("STORAGE_PROVIDER", "vercel-blob");
  vi.resetModules();
  expect((await import("@/lib/env")).env().APP_URL).toBe("https://space.example");
  vi.stubEnv("STORAGE_PROVIDER", "local"); vi.resetModules();
  const fresh = await import("@/lib/env");
  expect(() => fresh.env()).toThrow(/vercel-blob/);
});
