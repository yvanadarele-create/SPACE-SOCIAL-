import { randomUUID } from "node:crypto";
import { and, desc, eq, gt, inArray, ne, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db, schema } from "@/db";
import { env } from "@/lib/env";
import type { Currency } from "@/lib/money";
import { DAY } from "@/lib/time";
import { assertInGoodStanding, assertRole, isAdmin, type Actor } from "../actor";
import { isProviderEnabled, providerById, providerFor, type PaymentState, type RefundState } from "../adapters/payments";
import { audit } from "../audit";
import { decrypt } from "../crypto";
import { AppError } from "../errors";
import { log } from "../log";
import { notify, notifyAdmins } from "../notify";
import { lockBooking, mentorMeetingUrl, moveBooking } from "./bookings";

const b = schema.bookings, p = schema.payments, rf = schema.refunds, po = schema.payouts;
export const HOLD_DAYS = 7;

/** Opens checkout with the payment company. The amount comes from the booking row, never from the request. */
export async function startCheckout(actor: Actor, bookingId: string): Promise<string> {
  assertInGoodStanding(actor);
  const [row] = await db.select().from(b).where(eq(b.id, bookingId));
  if (!row || row.seekerId !== actor.id) throw new AppError("not_found");
  if (!["accepted", "awaiting_payment"].includes(row.status) || row.startsAt.getTime() < Date.now()) throw new AppError("nothing_to_pay");
  const provider = providerFor(row.currency);
  if (!provider) throw new AppError("currency_unsupported");

  const [open] = await db.select().from(p).where(and(eq(p.bookingId, bookingId), eq(p.status, "pending"), eq(p.provider, provider.id), gt(p.createdAt, new Date(Date.now() - 20 * 60_000)))).orderBy(desc(p.createdAt)).limit(1);
  if (open?.checkoutUrl) return open.checkoutUrl;

  const reference = randomUUID();
  let checkout;
  try {
    checkout = await provider.createCheckout({
      reference, amountMinor: row.priceMinor, currency: row.currency as Currency, email: actor.email,
      description: "Space Social session", returnUrl: `${env().APP_URL}/bookings/${bookingId}?payment=return`,
    });
  } catch (e) {
    log.error("payment.checkout_failed", e, { provider: provider.id, bookingId });
    throw new AppError("payment_unavailable");
  }
  await db.transaction(async (tx) => {
    const cur = await lockBooking(tx, bookingId);
    if (!["accepted", "awaiting_payment"].includes(cur.status)) throw new AppError("nothing_to_pay");
    await tx.insert(p).values({ bookingId, provider: provider.id, providerRef: checkout.providerRef, checkoutUrl: checkout.url, amountMinor: cur.priceMinor, currency: cur.currency, isTest: provider.isTest });
    if (cur.status === "accepted") await moveBooking(tx, cur, "awaiting_payment", actor.id, { paymentStatus: "pending" });
    else await tx.update(b).set({ paymentStatus: "pending" }).where(eq(b.id, bookingId));
    await audit("payment.started", { actorId: actor.id, targetType: "booking", targetId: bookingId, metadata: { provider: provider.id }, tx });
  });
  return checkout.url;
}

/**
 * The only function that can mark a booking as paid. It receives what the payment company says,
 * checks amount and currency against our own record, and is safe to call any number of times.
 */
export async function applyPaymentState(providerId: string, providerRef: string, state: PaymentState) {
  const result = await db.transaction(async (tx) => {
    const [found] = await tx.select().from(p).where(and(eq(p.provider, providerId), eq(p.providerRef, providerRef)));
    if (!found) return { kind: "unknown" as const };
    const booking = await lockBooking(tx, found.bookingId);
    const [pay] = await tx.select().from(p).where(eq(p.id, found.id)).for("update");
    if (pay.status === "succeeded" || state.status === "pending") return { kind: "unchanged" as const };
    if (state.status === "failed") {
      if (pay.status === "failed") return { kind: "unchanged" as const };
      await tx.update(p).set({ status: "failed" }).where(eq(p.id, pay.id));
      if (booking.status === "awaiting_payment") await tx.update(b).set({ paymentStatus: "failed" }).where(eq(b.id, booking.id));
      await audit("payment.failed", { targetType: "booking", targetId: booking.id, tx });
      return { kind: "failed" as const, booking };
    }
    const [flagged] = await tx.select({ id: schema.auditLogs.id }).from(schema.auditLogs)
      .where(and(inArray(schema.auditLogs.event, ["payment.mismatch", "payment.duplicate"]), eq(schema.auditLogs.targetId, pay.id))).limit(1);
    if (flagged) return { kind: "unchanged" as const }; // already waiting for an administrator
    if (state.amountMinor !== pay.amountMinor || state.currency !== pay.currency) {
      await audit("payment.mismatch", { targetType: "payment", targetId: pay.id, metadata: { expected: `${pay.amountMinor} ${pay.currency}`, received: `${state.amountMinor} ${state.currency}` }, tx });
      return { kind: "mismatch" as const, booking };
    }
    const [already] = await tx.select({ id: p.id }).from(p).where(and(eq(p.bookingId, booking.id), eq(p.status, "succeeded")));
    if (already) {
      await audit("payment.duplicate", { targetType: "payment", targetId: pay.id, tx });
      return { kind: "mismatch" as const, booking };
    }
    await tx.update(p).set({ status: "succeeded", confirmedAt: new Date() }).where(eq(p.id, pay.id));
    await audit("payment.confirmed", { targetType: "payment", targetId: pay.id, metadata: { provider: providerId }, tx });
    if (booking.status === "awaiting_payment") {
      await moveBooking(tx, booking, "confirmed", null, { paymentStatus: "paid", meetingUrl: booking.meetingUrl ?? (await mentorMeetingUrl(tx, booking.mentorId)) });
      return { kind: "confirmed" as const, booking };
    }
    // The money arrived after the booking was cancelled: give it back.
    await tx.update(b).set({ paymentStatus: "paid" }).where(eq(b.id, booking.id));
    return { kind: "late" as const, booking };
  });
  if (result.kind === "confirmed") {
    for (const uid of [result.booking.seekerId, result.booking.mentorId]) await notify(uid, "booking_confirmed", {}, `/bookings/${result.booking.id}`);
  } else if (result.kind === "failed") {
    await notify(result.booking.seekerId, "payment_failed", {}, `/bookings/${result.booking.id}`);
  } else if (result.kind === "late") {
    await refundBooking(result.booking.id, "payment received after cancellation");
  } else if (result.kind === "mismatch") {
    log.warn("payment.needs_review", { providerRef });
    await notifyAdmins("payment", "/admin/transactions");
  }
  return result.kind;
}

/** Asks the company about unfinished payments: after the seeker returns, on a webhook, and on a schedule. */
export async function syncPayment(providerId: string, providerRef: string) {
  const provider = providerById(providerId);
  if (!provider) return "unknown";
  return applyPaymentState(providerId, providerRef, await provider.getPayment(providerRef));
}
export async function syncBookingPayments(actor: Actor, bookingId: string) {
  const rows = await db.select({ p }).from(p).innerJoin(b, eq(b.id, p.bookingId)).where(and(eq(b.id, bookingId), eq(b.seekerId, actor.id), eq(p.status, "pending")));
  for (const r of rows) await syncPayment(r.p.provider, r.p.providerRef).catch((e) => log.error("payment.sync_failed", e, { bookingId }));
}

/** The test checkout page. Refuses unless the test provider is enabled, which production forbids. */
export async function simulateTestPayment(actor: Actor, reference: string, outcome: "succeeded" | "failed") {
  if (!isProviderEnabled("test")) throw new AppError("not_found");
  const t = await getTestPayment(actor, reference);
  await applyPaymentState("test", reference, { status: outcome, amountMinor: t.amountMinor, currency: t.currency });
  return t.bookingId;
}
export async function getTestPayment(actor: Actor, reference: string) {
  const [r] = await db.select({ p, seekerId: b.seekerId }).from(p).innerJoin(b, eq(b.id, p.bookingId)).where(and(eq(p.provider, "test"), eq(p.providerRef, reference)));
  if (!r || r.seekerId !== actor.id) throw new AppError("not_found");
  return r.p;
}

/** Starts a full refund. The booking only becomes "refunded" once the company confirms it. */
export async function refundBooking(bookingId: string, reason: string) {
  const prepared = await db.transaction(async (tx) => {
    await lockBooking(tx, bookingId);
    const [pay] = await tx.select().from(p).where(and(eq(p.bookingId, bookingId), eq(p.status, "succeeded")));
    if (!pay) return null;
    const [live] = await tx.select().from(rf).where(and(eq(rf.paymentId, pay.id), ne(rf.status, "failed")));
    if (live) return null;
    const [refund] = await tx.insert(rf).values({ paymentId: pay.id, amountMinor: pay.amountMinor, reason }).returning();
    await tx.update(b).set({ paymentStatus: "refund_pending" }).where(eq(b.id, bookingId));
    await audit("refund.started", { targetType: "booking", targetId: bookingId, tx });
    return { pay, refund };
  });
  if (!prepared) return;
  const { pay, refund } = prepared;
  let state: RefundState;
  try {
    state = await providerById(pay.provider)!.refund({ providerRef: pay.providerRef, refundId: refund.id, amountMinor: refund.amountMinor, currency: pay.currency });
  } catch (e) {
    log.error("refund.request_failed", e, { refundId: refund.id });
    state = { status: "failed", providerRef: null, failure: "request_failed" };
  }
  await applyRefundState(refund.id, state);
}

export async function applyRefundState(refundId: string, state: RefundState) {
  const done = await db.transaction(async (tx) => {
    const [r] = await tx.select().from(rf).where(eq(rf.id, refundId)).for("update");
    if (!r || r.status === "succeeded") return null;
    const [pay] = await tx.select().from(p).where(eq(p.id, r.paymentId));
    const booking = await lockBooking(tx, pay.bookingId);
    await tx.update(rf).set({ status: state.status, providerRef: state.providerRef ?? r.providerRef, failure: state.failure ?? null }).where(eq(rf.id, refundId));
    if (state.status === "succeeded") {
      await moveBooking(tx, booking, "refunded", null, { paymentStatus: "refunded" });
      return { booking, status: "succeeded" as const };
    }
    return { booking, status: state.status };
  });
  if (done?.status === "succeeded") await notify(done.booking.seekerId, "refund_succeeded", {}, `/bookings/${done.booking.id}`);
  if (done?.status === "failed") await notifyAdmins("refund", "/admin/transactions");
}
export async function applyRefundWebhook(providerId: string, ev: { paymentRef: string; refundRef: string | null; status: RefundState["status"]; failure?: string }) {
  const [r] = await db.select({ id: rf.id }).from(rf).innerJoin(p, eq(p.id, rf.paymentId)).where(and(eq(p.provider, providerId), eq(p.providerRef, ev.paymentRef), eq(rf.status, "pending"))).orderBy(desc(rf.createdAt)).limit(1);
  if (r) await applyRefundState(r.id, { status: ev.status, providerRef: ev.refundRef, failure: ev.failure });
}
export async function retryRefund(admin: Actor, bookingId: string) {
  if (!isAdmin(admin)) throw new AppError("forbidden");
  const [r] = await db.select({ s: rf.status }).from(rf).innerJoin(p, eq(p.id, rf.paymentId)).where(eq(p.bookingId, bookingId)).orderBy(desc(rf.createdAt)).limit(1);
  if (r?.s !== "failed") throw new AppError("invalid_transition");
  await db.insert(schema.adminActions).values({ adminId: admin.id, action: "refund.retry", targetType: "booking", targetId: bookingId });
  await refundBooking(bookingId, "retried by an administrator");
}

/* ---------- Earnings and payouts ---------- */

export type Balance = { currency: string; onHold: number; available: number; inPayout: number; paidOut: number; fees: number; gross: number };

/** Worked out from bookings and payouts each time, so there is no separate balance that could drift. */
export async function mentorBalances(mentorId: string, tx: Pick<typeof db, "select"> = db): Promise<Balance[]> {
  const holdUntil = new Date(Date.now() - HOLD_DAYS * DAY);
  const earned = await tx.select({
    currency: b.currency,
    onHold: sql<number>`coalesce(sum(${b.priceMinor} - ${b.feeMinor}) filter (where ${b.completedAt} > ${holdUntil}), 0)::int`,
    cleared: sql<number>`coalesce(sum(${b.priceMinor} - ${b.feeMinor}) filter (where ${b.completedAt} <= ${holdUntil}), 0)::int`,
    fees: sql<number>`coalesce(sum(${b.feeMinor}), 0)::int`, gross: sql<number>`coalesce(sum(${b.priceMinor}), 0)::int`,
  }).from(b).where(and(eq(b.mentorId, mentorId), eq(b.status, "completed"), eq(b.paymentStatus, "paid"))).groupBy(b.currency);
  const out = await tx.select({
    currency: po.currency,
    moving: sql<number>`coalesce(sum(${po.amountMinor}) filter (where ${po.status} in ('requested','processing')), 0)::int`,
    paid: sql<number>`coalesce(sum(${po.amountMinor}) filter (where ${po.status} = 'paid'), 0)::int`,
  }).from(po).where(eq(po.mentorId, mentorId)).groupBy(po.currency);
  return earned.map((e) => {
    const o = out.find((x) => x.currency === e.currency);
    return { currency: e.currency, onHold: e.onHold, available: e.cleared - (o?.moving ?? 0) - (o?.paid ?? 0), inPayout: o?.moving ?? 0, paidOut: o?.paid ?? 0, fees: e.fees, gross: e.gross };
  });
}

export async function requestPayout(actor: Actor, currency: string) {
  assertRole(actor, "mentor");
  assertInGoodStanding(actor);
  await db.transaction(async (tx) => {
    const [m] = await tx.select().from(schema.mentorProfiles).where(eq(schema.mentorProfiles.userId, actor.id)).for("update");
    if (!m?.payoutDetailsEnc) throw new AppError("payout_details_missing");
    const bal = (await mentorBalances(actor.id, tx)).find((x) => x.currency === currency);
    if (!bal || bal.available <= 0) throw new AppError("nothing_to_pay");
    const [row] = await tx.insert(po).values({ mentorId: actor.id, amountMinor: bal.available, currency }).returning();
    await audit("payout.requested", { actorId: actor.id, targetType: "payout", targetId: row.id, tx });
  });
  await notifyAdmins(actor.displayName, "/admin/transactions");
}

/** Space Social sends payouts by hand for now. "Paid" needs the transfer's own reference, so nothing is invented. */
export async function updatePayout(admin: Actor, id: string, status: "processing" | "paid" | "failed", reference?: string, note?: string) {
  if (!isAdmin(admin)) throw new AppError("forbidden");
  if (status === "paid" && !reference) throw new AppError("reason_required");
  const row = await db.transaction(async (tx) => {
    const [cur] = await tx.select().from(po).where(eq(po.id, id)).for("update");
    if (!cur) throw new AppError("not_found");
    if (cur.status === "paid" || cur.status === "failed") throw new AppError("invalid_transition");
    await tx.update(po).set({ status, reference: reference ?? cur.reference, note, processedBy: admin.id, paidAt: status === "paid" ? new Date() : null }).where(eq(po.id, id));
    await tx.insert(schema.adminActions).values({ adminId: admin.id, action: `payout.${status}`, targetType: "payout", targetId: id, reason: reference ?? note });
    await audit(`payout.${status}`, { actorId: admin.id, targetType: "payout", targetId: id, tx });
    return cur;
  });
  await notify(row.mentorId, "payout_updated", {}, "/mentor/earnings");
}
export async function revealPayoutDetails(admin: Actor, mentorId: string) {
  if (!isAdmin(admin)) throw new AppError("forbidden");
  const [m] = await db.select({ method: schema.mentorProfiles.payoutMethod, enc: schema.mentorProfiles.payoutDetailsEnc }).from(schema.mentorProfiles).where(eq(schema.mentorProfiles.userId, mentorId));
  await audit("payout.details_viewed", { actorId: admin.id, targetType: "user", targetId: mentorId });
  return m?.enc ? { method: m.method, details: decrypt(m.enc) } : null;
}

/* ---------- Reading ---------- */

const names = alias(schema.profiles, "n");
export const seekerTransactions = (userId: string) =>
  db.select({ p, bookingId: b.id, startsAt: b.startsAt, other: names.displayName, refund: rf.status }).from(p).innerJoin(b, eq(b.id, p.bookingId)).innerJoin(names, eq(names.userId, b.mentorId))
    .leftJoin(rf, and(eq(rf.paymentId, p.id), ne(rf.status, "failed"))).where(eq(b.seekerId, userId)).orderBy(desc(p.createdAt)).limit(200);
export const mentorTransactions = (userId: string) =>
  db.select({ b, other: names.displayName, isTest: p.isTest }).from(b).innerJoin(names, eq(names.userId, b.seekerId)).innerJoin(p, and(eq(p.bookingId, b.id), eq(p.status, "succeeded")))
    .where(eq(b.mentorId, userId)).orderBy(desc(b.startsAt)).limit(200);
export const mentorPayouts = (userId: string) => db.select().from(po).where(eq(po.mentorId, userId)).orderBy(desc(po.createdAt)).limit(100);

export async function runPaymentJobs() {
  const pending = await db.select({ provider: p.provider, ref: p.providerRef, bookingId: p.bookingId }).from(p)
    .where(and(eq(p.status, "pending"), ne(p.provider, "test"), gt(p.createdAt, new Date(Date.now() - 3 * DAY)))).limit(200);
  let changed = 0;
  for (const r of pending) {
    try { if ((await syncPayment(r.provider, r.ref)) === "confirmed") changed++; } catch (e) { log.error("payment.sync_failed", e, { bookingId: r.bookingId }); }
  }
  return { checked: pending.length, confirmed: changed };
}
export const liveBookingCount = async (userId: string) => {
  const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(b).where(and(sql`(${b.seekerId} = ${userId} or ${b.mentorId} = ${userId})`, inArray(b.status, ["accepted", "awaiting_payment", "confirmed", "disputed"])));
  return r.n;
};
