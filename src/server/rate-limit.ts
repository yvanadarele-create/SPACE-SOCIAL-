import { sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { AppError } from "./errors";

/** Fixed window counter kept in PostgreSQL, so that limits hold across several servers. */
export async function rateLimit(key: string, max: number, windowSeconds: number) {
  const t = schema.rateLimits;
  const reset = sql`now() + make_interval(secs => ${windowSeconds})`;
  const [row] = await db.insert(t).values({ key, count: 1, resetAt: reset as never }).onConflictDoUpdate({
    target: t.key,
    set: {
      count: sql`case when ${t.resetAt} < now() then 1 else ${t.count} + 1 end`,
      resetAt: sql`case when ${t.resetAt} < now() then ${reset} else ${t.resetAt} end`,
    },
  }).returning({ count: t.count });
  if (row.count > max) throw new AppError("rate_limited");
}
