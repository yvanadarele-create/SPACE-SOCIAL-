import { sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { isAdmin, type Actor } from "../actor";
import { AppError } from "../errors";

/** Questions that must all have the answer "none". Each one compares two records that were written separately. */
const CHECKS: Record<string, SQL> = {
  needsReview: sql`select p.id, p.provider_ref as ref from payments p where p.status <> 'succeeded' and exists (select 1 from audit_logs a where a.target_id = p.id::text and a.event in ('payment.mismatch', 'payment.duplicate'))`,
  paidWithoutPayment: sql`select b.id, b.id::text as ref from bookings b where b.payment_status = 'paid' and not exists (select 1 from payments p where p.booking_id = b.id and p.status = 'succeeded')`,
  paymentNotBooked: sql`select p.id, p.provider_ref as ref from payments p where p.status = 'succeeded' and not exists (select 1 from transactions t where t.kind = 'payment' and t.source_id = p.id and t.amount_minor = p.amount_minor and t.currency = p.currency)`,
  earningDiffers: sql`select p.id, p.provider_ref as ref from payments p left join earnings e on e.booking_id = p.booking_id where p.status = 'succeeded' and (e.booking_id is null or e.gross_minor <> p.amount_minor or e.currency <> p.currency)`,
  refundStuck: sql`select b.id, b.id::text as ref from bookings b where b.payment_status = 'refund_pending' and b.updated_at < now() - interval '2 days'`,
  refundNotBooked: sql`select r.id, coalesce(r.provider_ref, r.id::text) as ref from refunds r where r.status = 'succeeded' and not exists (select 1 from transactions t where t.kind = 'refund' and t.source_id = r.id and t.amount_minor = -r.amount_minor)`,
  payoutDiffers: sql`select o.id, coalesce(o.reference, o.id::text) as ref from payouts o where o.status <> 'failed' and o.amount_minor <> (select coalesce(sum(e.net_minor), 0) from earnings e where e.payout_id = o.id)`,
  paidTooMuch: sql`select min(t.id::text) as id, coalesce(u.display_name, t.mentor_id::text) as ref from transactions t left join profiles u on u.user_id = t.mentor_id where t.mentor_id is not null group by t.mentor_id, u.display_name, t.currency, t.is_test having sum(t.mentor_minor) < 0`,
  paymentOld: sql`select p.id, p.provider_ref as ref from payments p where p.status = 'pending' and p.provider <> 'test' and p.created_at < now() - interval '1 day' and p.created_at > now() - interval '3 days'`,
  webhookFailed: sql`select w.id, w.kind as ref from webhook_events w where w.status = 'failed' and w.created_at > now() - interval '30 days'`,
};
export type CheckName = "needsReview" | "paidWithoutPayment" | "paymentNotBooked" | "earningDiffers" | "refundStuck" | "refundNotBooked" | "payoutDiffers" | "paidTooMuch" | "paymentOld" | "webhookFailed";
export type BookTotal = { currency: string; isTest: boolean; received: number; refunded: number; commission: number; owed: number; paidOut: number };

/** Compares our own records with each other and adds up the book. What the payment company's own statement says still has to be read there. */
export async function reconcile(admin: Actor) {
  if (!isAdmin(admin)) throw new AppError("forbidden");
  const problems: { check: CheckName; n: number; refs: string[] }[] = [];
  for (const [check, q] of Object.entries(CHECKS)) {
    const r = await db.execute<{ n: number; refs: string[] | null }>(sql`select count(*)::int as n, (array_agg(x.ref))[1:5] as refs from (${q}) x`);
    if (r.rows[0].n) problems.push({ check: check as CheckName, n: r.rows[0].n, refs: r.rows[0].refs ?? [] });
  }
  const t = await db.execute<Record<string, string | boolean>>(sql`
    select currency, is_test, coalesce(sum(amount_minor) filter (where kind = 'payment'), 0) as received, coalesce(-sum(amount_minor) filter (where kind = 'refund'), 0) as refunded,
      sum(commission_minor) as commission, sum(mentor_minor) as owed, coalesce(-sum(amount_minor) filter (where kind in ('payout', 'payout_reversal')), 0) as paid_out
    from transactions group by currency, is_test order by is_test, currency`);
  const totals: BookTotal[] = t.rows.map((r) => ({ currency: String(r.currency), isTest: !!r.is_test, received: Number(r.received), refunded: Number(r.refunded), commission: Number(r.commission), owed: Number(r.owed), paidOut: Number(r.paid_out) }));
  return { problems, totals };
}
