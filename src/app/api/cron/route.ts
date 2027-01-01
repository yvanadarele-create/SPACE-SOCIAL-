import { createHash, timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";
import { runJobs } from "@/server/jobs";

export const maxDuration = 300;
const hash = (s: string) => createHash("sha256").update(s).digest();
/** Call every 15 minutes: reminders, expiry, automatic completion, unfinished payments, erasure and retention. */
export async function POST(req: Request) {
  if (!timingSafeEqual(hash(req.headers.get("authorization") ?? ""), hash(`Bearer ${env().CRON_SECRET}`))) return new Response(null, { status: 401 });
  const out = await runJobs();
  return Response.json(out, { status: Object.values(out).includes("failed") ? 500 : 200 });
}
/** Vercel's scheduler only sends GET, with the same secret. */
export const GET = POST;
