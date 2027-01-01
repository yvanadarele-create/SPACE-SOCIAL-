import { createHash, timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";
import { log } from "@/server/log";
import { runBookingJobs } from "@/server/services/bookings";
import { runPaymentJobs } from "@/server/services/payments";
import { runPrivacyJobs } from "@/server/services/privacy";

const hash = (s: string) => createHash("sha256").update(s).digest();
/** Call every 15 minutes: reminders, expiry, automatic completion, unfinished payments, erasure and retention. */
export async function POST(req: Request) {
  if (!timingSafeEqual(hash(req.headers.get("authorization") ?? ""), hash(`Bearer ${env().CRON_SECRET}`))) return new Response(null, { status: 401 });
  const out: Record<string, unknown> = {};
  for (const [name, job] of Object.entries({ bookings: () => runBookingJobs(), payments: runPaymentJobs, privacy: () => runPrivacyJobs() })) {
    try { out[name] = await job(); } catch (e) { log.error("cron.failed", e, { job: name }); out[name] = "failed"; }
  }
  return Response.json(out, { status: Object.values(out).includes("failed") ? 500 : 200 });
}
