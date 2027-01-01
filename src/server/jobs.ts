import { AppError } from "./errors";
import { log } from "./log";
import { rateLimit } from "./rate-limit";
import { runBookingJobs } from "./services/bookings";
import { runPaymentJobs } from "./services/payments";
import { runPrivacyJobs } from "./services/privacy";

/** Every job may run at any time and several times: each one only touches what is due. */
export async function runJobs(): Promise<Record<string, unknown>> {
  const out: Record<string, unknown> = {};
  for (const [name, job] of Object.entries({ bookings: () => runBookingJobs(), payments: runPaymentJobs, privacy: () => runPrivacyJobs() })) {
    try { out[name] = await job(); } catch (e) { log.error("cron.failed", e, { job: name }); out[name] = "failed"; }
  }
  return out;
}

const EVERY = 15 * 60;
let asked = 0;
/**
 * For a host whose scheduler runs too rarely (Vercel's free plan: once a day). Called after a page was sent, it runs
 * the jobs when nobody has in the last 15 minutes. The claim is kept in the database, so one server wins it.
 */
export async function runJobsIfDue(now = Date.now()): Promise<boolean> {
  if (now - asked < 60_000) return false;
  asked = now;
  try { await rateLimit("jobs:run", 1, EVERY); } catch (e) {
    if (!(e instanceof AppError)) log.error("cron.claim_failed", e);
    return false;
  }
  await runJobs();
  return true;
}
