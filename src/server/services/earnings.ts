import { and, eq, inArray, lte, notInArray, sql } from "drizzle-orm";
import { db, schema, type Executor, type Tx } from "@/db";
import { DAY } from "@/lib/time";

const e = schema.earnings, b = schema.bookings, p = schema.payments;
export type EarningStatus = (typeof schema.earningStatus.enumValues)[number];
/** Days between the end of a session and the day its money can be paid out. Same length as the time to open a dispute. */
export const HOLD_DAYS = 7;

/** Where the money of a booking belongs, read from the booking itself. Nobody sets this by hand. */
function stateOf(row: typeof b.$inferSelect, now: Date): { status: EarningStatus; releaseAt: Date | null } {
  if (row.paymentStatus === "refunded") return { status: "refunded", releaseAt: null };
  if (row.paymentStatus === "refund_pending") return { status: "refunding", releaseAt: null };
  if (row.status === "disputed") return { status: "disputed", releaseAt: null };
  // A seeker who cancels too late for a refund still owes the mentor the reserved time.
  const from = row.status === "completed" ? row.completedAt : row.status === "cancelled" ? row.startsAt : null;
  if (!from) return { status: "pending", releaseAt: null };
  const releaseAt = new Date(from.getTime() + HOLD_DAYS * DAY);
  return { status: releaseAt <= now ? "available" : "eligible", releaseAt };
}

/** Called after every change of a booking or its payment, in the same transaction. Money already on its way out is never touched. */
export async function syncEarning(tx: Tx, bookingId: string) {
  const [r] = await tx.select({ b, isTest: p.isTest }).from(b).innerJoin(p, and(eq(p.bookingId, b.id), eq(p.status, "succeeded"))).where(eq(b.id, bookingId));
  if (!r) return;
  const s = stateOf(r.b, new Date());
  await tx.insert(e).values({
    bookingId, mentorId: r.b.mentorId, grossMinor: r.b.priceMinor, commissionMinor: r.b.feeMinor, netMinor: r.b.priceMinor - r.b.feeMinor, currency: r.b.currency, isTest: r.isTest, ...s,
  }).onConflictDoUpdate({ target: e.bookingId, set: s, setWhere: notInArray(e.status, ["in_payout", "paid"]) });
}
/** Money whose waiting time is over becomes available. */
export async function releaseEarnings(tx: Executor = db, now = new Date()) {
  return (await tx.update(e).set({ status: "available" }).where(and(eq(e.status, "eligible"), lte(e.releaseAt, now))).returning({ id: e.bookingId })).length;
}

export async function recordTransaction(tx: Tx, row: typeof schema.transactions.$inferInsert) {
  await tx.insert(schema.transactions).values(row).onConflictDoNothing();
}

/** gross = fees + net, and net = pending + onHold + disputed + available + inPayout + paidOut. Refunded sessions are in none of them. */
export type Balance = { currency: string; gross: number; fees: number; net: number; pending: number; onHold: number; disputed: number; available: number; inPayout: number; paidOut: number };
export async function mentorBalances(mentorId: string, tx: Executor = db): Promise<Balance[]> {
  await releaseEarnings(tx);
  const net = (s: EarningStatus) => sql<number>`coalesce(sum(${e.netMinor}) filter (where ${e.status} = ${s}), 0)::bigint`.mapWith(Number);
  return tx.select({
    currency: e.currency, gross: sql<number>`sum(${e.grossMinor})::bigint`.mapWith(Number), fees: sql<number>`sum(${e.commissionMinor})::bigint`.mapWith(Number), net: sql<number>`sum(${e.netMinor})::bigint`.mapWith(Number),
    pending: net("pending"), onHold: net("eligible"), disputed: net("disputed"), available: net("available"), inPayout: net("in_payout"), paidOut: net("paid"),
  }).from(e).where(and(eq(e.mentorId, mentorId), notInArray(e.status, ["refunding", "refunded"]))).groupBy(e.currency).orderBy(e.currency);
}
export async function mentorSessionCounts(mentorId: string) {
  const [r] = await db.select({
    completed: sql<number>`count(*) filter (where ${b.status} = 'completed')::int`,
    upcoming: sql<number>`count(*) filter (where ${b.status} = 'confirmed' and ${b.endsAt} > now())::int`,
  }).from(b).where(and(eq(b.mentorId, mentorId), inArray(b.status, ["completed", "confirmed"])));
  return r;
}
