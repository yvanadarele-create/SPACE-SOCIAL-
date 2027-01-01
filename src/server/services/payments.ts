import { randomUUID } from "node:crypto";
import { and, desc, eq, gt, inArray, ne, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db, schema, type Tx } from "@/db";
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
import { countCompleted, lockBooking, mentorMeetingUrl, moveBooking } from "./bookings";
import { recordTransaction, releaseEarnings, syncEarning } from "./earnings";

const b = schema.bookings, p = schema.payments, rf = schema.refunds, po = schema.payouts, e = schema.earnings;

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
    await recordTransaction(tx, { kind: "payment", sourceId: pay.id, bookingId: booking.id, mentorId: booking.mentorId, amountMinor: pay.amountMinor, commissionMinor: booking.feeMinor, mentorMinor: pay.amountMinor - booking.feeMinor, currency: pay.currency, provider: pay.provider, isTest: pay.isTest });
    if (booking.status === "awaiting_payment") {
      await moveBooking(tx, booking, "confirmed", null, { paymentStatus: "paid", meetingUrl: booking.meetingUrl ?? (await mentorMeetingUrl(tx, booking.mentorId)) });
      return { kind: "confirmed" as const, booking };
    }
    // The money arrived after the booking was cancelled: give it back.
    await tx.update(b).set({ paymentStatus: "refund_pending" }).where(eq(b.id, booking.id));
    await syncEarning(tx, booking.id);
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
    const [gone] = await tx.select({ s: e.status }).from(e).where(and(eq(e.bookingId, bookingId), inArray(e.status, ["in_payout", "paid"])));
    if (gone) throw new AppError("already_paid_out");
    const [refund] = await tx.insert(rf).values({ paymentId: pay.id, amountMinor: pay.amountMinor, reason }).returning();
    await tx.update(b).set({ paymentStatus: "refund_pending" }).where(eq(b.id, bookingId));
    await syncEarning(tx, bookingId);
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
      await countCompleted(tx, booking.mentorId);
      await recordTransaction(tx, { kind: "refund", sourceId: r.id, bookingId: booking.id, mentorId: booking.mentorId, amountMinor: -r.amountMinor, commissionMinor: -booking.feeMinor, mentorMinor: booking.feeMinor - r.amountMinor, currency: pay.currency, provider: pay.provider, isTest: pay.isTest });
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

/** An administrator gives the money back. A confirmed session is cancelled instead, which refunds it too. */
export async function adminRefund(admin: Actor, bookingId: string, reason: string) {
  if (!isAdmin(admin)) throw new AppError("forbidden");
  const [row] = await db.select().from(b).where(eq(b.id, bookingId));
  if (!row) throw new AppError("not_found");
  if (row.seekerId === admin.id || row.mentorId === admin.id) throw new AppError("forbidden");
  if (row.paymentStatus !== "paid" || !["completed", "cancelled"].includes(row.status)) throw new AppError("invalid_transition");
  await refundBooking(bookingId, `administrator: ${reason}`.slice(0, 200));
  await db.insert(schema.adminActions).values({ adminId: admin.id, action: "refund.started", targetType: "booking", targetId: bookingId, reason });
  await notify(row.mentorId, "earning_refunded", {}, `/bookings/${bookingId}`);
}

/* ---------- Payouts ---------- */

export async function requestPayout(actor: Actor, currency: string) {
  assertRole(actor, "mentor");
  assertInGoodStanding(actor);
  await db.transaction(async (tx) => {
    const [m] = await tx.select().from(schema.mentorProfiles).where(eq(schema.mentorProfiles.userId, actor.id)).for("update");
    if (!m?.payoutDetailsEnc) throw new AppError("payout_details_missing");
    await releaseEarnings(tx);
    const ready = await tx.select().from(e).where(and(eq(e.mentorId, actor.id), eq(e.currency, currency), eq(e.status, "available"))).for("update");
    const amountMinor = ready.reduce((n, r) => n + r.netMinor, 0);
    if (amountMinor <= 0) throw new AppError("nothing_to_pay");
    const [row] = await tx.insert(po).values({ mentorId: actor.id, amountMinor, currency }).returning();
    await tx.update(e).set({ status: "in_payout", payoutId: row.id }).where(inArray(e.bookingId, ready.map((r) => r.bookingId)));
    await audit("payout.requested", { actorId: actor.id, targetType: "payout", targetId: row.id, tx });
  });
  await notifyAdmins(actor.displayName, "/admin/transactions");
}

/**
 * Transfers are sent by hand until a payment company does it for us. "Paid" needs the transfer's own reference and the
 * administrator's word that the bank or operator confirmed it. A message from the payment company does the same by itself.
 */
export async function updatePayout(admin: Actor, id: string, status: "processing" | "paid" | "failed", input: { reference?: string; note?: string; confirmed?: boolean } = {}) {
  if (!isAdmin(admin)) throw new AppError("forbidden");
  if (status === "failed" && !input.note?.trim()) throw new AppError("reason_required");
  const row = await db.transaction(async (tx) => {
    const [cur] = await tx.select().from(po).where(eq(po.id, id)).for("update");
    if (!cur) throw new AppError("not_found");
    if (cur.mentorId === admin.id) throw new AppError("forbidden");
    if (cur.status === "paid" || cur.status === "failed") throw new AppError("invalid_transition");
    if (status === "paid" && (!input.confirmed || !(input.reference ?? cur.reference))) throw new AppError("payout_unconfirmed");
    await settlePayout(tx, cur, status, { reference: input.reference, note: input.note, via: "operator" });
    await tx.update(po).set({ processedBy: admin.id }).where(eq(po.id, id));
    await tx.insert(schema.adminActions).values({ adminId: admin.id, action: `payout.${status}`, targetType: "payout", targetId: id, reason: input.reference ?? input.note });
    await audit(`payout.${status}`, { actorId: admin.id, targetType: "payout", targetId: id, tx });
    return cur;
  });
  await notify(row.mentorId, "payout_updated", {}, "/mentor/earnings");
}
async function settlePayout(tx: Tx, cur: typeof po.$inferSelect, status: "processing" | "paid" | "failed", o: { reference?: string; note?: string; via: "provider" | "operator"; provider?: string }) {
  await tx.update(po).set({ status, reference: o.reference ?? cur.reference, note: o.note ?? cur.note, paidAt: status === "paid" ? new Date() : null, confirmedVia: status === "paid" ? o.via : null }).where(eq(po.id, cur.id));
  if (status === "processing") return;
  const [t] = await tx.select({ test: sql<boolean>`coalesce(bool_or(${e.isTest}), false)` }).from(e).where(eq(e.payoutId, cur.id));
  const line = { mentorId: cur.mentorId, commissionMinor: 0, currency: cur.currency, provider: o.provider ?? "operator", isTest: t.test, sourceId: cur.id };
  if (status === "paid") {
    await tx.update(e).set({ status: "paid" }).where(eq(e.payoutId, cur.id));
    await recordTransaction(tx, { ...line, kind: "payout", amountMinor: -cur.amountMinor, mentorMinor: -cur.amountMinor });
  } else {
    // The transfer did not arrive, so the money is the mentor's to ask for again.
    await tx.update(e).set({ status: "available", payoutId: null }).where(eq(e.payoutId, cur.id));
    if (cur.status === "paid") await recordTransaction(tx, { ...line, kind: "payout_reversal", amountMinor: cur.amountMinor, mentorMinor: cur.amountMinor });
  }
}
/** The payment company says what became of a transfer. Found by the transfer's reference; safe to receive twice. */
export async function applyPayoutWebhook(provider: string, ev: { reference: string; status: "paid" | "failed" }) {
  const row = await db.transaction(async (tx) => {
    const [cur] = await tx.select().from(po).where(eq(po.reference, ev.reference)).for("update");
    if (!cur || cur.status === ev.status || cur.status === "failed") return null;
    await settlePayout(tx, cur, ev.status, { via: "provider", provider });
    await audit(`payout.${ev.status}`, { targetType: "payout", targetId: cur.id, metadata: { provider }, tx });
    return cur;
  });
  if (!row) return;
  await notify(row.mentorId, "payout_updated", {}, "/mentor/earnings");
  if (ev.status === "failed") await notifyAdmins("payout", "/admin/transactions");
}

/* ---------- Messages from payment companies ---------- */

/** True when this exact message was already handled. A message that failed the first time is tried again. */
export async function beginWebhook(provider: string, digest: string, kind: string) {
  const w = schema.webhookEvents;
  const [row] = await db.insert(w).values({ provider, digest, kind }).onConflictDoUpdate({ target: [w.provider, w.digest], set: { attempts: sql`${w.attempts} + 1` } }).returning();
  return { id: row.id, done: row.status === "done" };
}
export const endWebhook = (id: string, ok: boolean) => db.update(schema.webhookEvents).set({ status: ok ? "done" : "failed", processedAt: new Date() }).where(eq(schema.webhookEvents.id, id));

/* ---------- Payout details ---------- */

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
export const mentorEarnings = (userId: string, limit = 100) =>
  db.select({ e, startsAt: b.startsAt, feeBps: b.feeBps, other: names.displayName }).from(e).innerJoin(b, eq(b.id, e.bookingId)).innerJoin(names, eq(names.userId, b.seekerId))
    .where(eq(e.mentorId, userId)).orderBy(desc(b.startsAt)).limit(limit);
export const mentorPayouts = (userId: string) => db.select().from(po).where(eq(po.mentorId, userId)).orderBy(desc(po.createdAt)).limit(100);

export async function runPaymentJobs() {
  const pending = await db.select({ provider: p.provider, ref: p.providerRef, bookingId: p.bookingId }).from(p)
    .where(and(eq(p.status, "pending"), ne(p.provider, "test"), gt(p.createdAt, new Date(Date.now() - 3 * DAY)))).limit(200);
  let changed = 0;
  for (const r of pending) {
    try { if ((await syncPayment(r.provider, r.ref)) === "confirmed") changed++; } catch (e) { log.error("payment.sync_failed", e, { bookingId: r.bookingId }); }
  }
  // A refund that was decided but never reached the payment company, for example because the server stopped in between.
  const owed = await db.select({ id: b.id }).from(b).innerJoin(p, and(eq(p.bookingId, b.id), eq(p.status, "succeeded"))).where(and(eq(b.paymentStatus, "refund_pending"), sql`not exists (select 1 from refunds where payment_id = ${p.id})`)).limit(100);
  for (const r of owed) await refundBooking(r.id, "finished by the scheduled check");
  return { checked: pending.length, confirmed: changed, released: await releaseEarnings(), refundsResumed: owed.length };
}
export const liveBookingCount = async (userId: string) => {
  const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(b).where(and(sql`(${b.seekerId} = ${userId} or ${b.mentorId} = ${userId})`, inArray(b.status, ["accepted", "awaiting_payment", "confirmed", "disputed"])));
  return r.n;
};
