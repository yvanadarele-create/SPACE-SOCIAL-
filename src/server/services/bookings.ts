import { and, asc, desc, eq, gte, inArray, lt, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db, schema, type Tx } from "@/db";
import { platformFee } from "@/lib/money";
import { DAY, HOUR } from "@/lib/time";
import { assertInGoodStanding, assertRole, isAdmin, type Actor } from "../actor";
import { closeRoom, isMeetingUrl, meetingUrlFor, roomsOnSite } from "../adapters/meeting";
import { audit } from "../audit";
import { AppError, pgCode } from "../errors";
import { log } from "../log";
import { notify, notifyAdmins } from "../notify";
import { isBlockedBetween } from "./blocks";
import { currentCommissionBps } from "./commission";
import { listed, slotsForMentor } from "./discovery";
import { syncEarning } from "./earnings";
import { guardText } from "./moderation";
import { refundBooking } from "./payments";

const b = schema.bookings;
export type Booking = typeof b.$inferSelect;
export type BookingStatus = Booking["status"];

/** Policy, shown to users in the cancellation page and in the booking screen. */
export const FREE_CANCEL_HOURS = 24;
export const DISPUTE_DAYS = 7;
const MAX_OPEN_REQUESTS = 10;

/** Every status change in the product. A change that is not listed here cannot happen. */
const TRANSITIONS: Record<BookingStatus, BookingStatus[]> = {
  requested: ["accepted", "confirmed", "declined", "cancelled"],
  accepted: ["awaiting_payment", "cancelled"],
  awaiting_payment: ["confirmed", "cancelled"],
  confirmed: ["completed", "cancelled", "disputed"],
  completed: ["disputed", "refunded"],
  disputed: ["completed", "refunded"],
  cancelled: ["refunded"],
  declined: [],
  refunded: [],
};

export async function lockBooking(tx: Tx, id: string): Promise<Booking> {
  const [row] = await tx.select().from(b).where(eq(b.id, id)).for("update");
  if (!row) throw new AppError("not_found");
  return row;
}
export async function moveBooking(tx: Tx, row: Booking, to: BookingStatus, actorId: string | null, set: Partial<typeof b.$inferInsert> = {}): Promise<Booking> {
  if (!TRANSITIONS[row.status].includes(to)) throw new AppError("invalid_transition", { from: row.status, to });
  const [next] = await tx.update(b).set({ ...set, status: to }).where(eq(b.id, row.id)).returning();
  await tx.insert(schema.bookingEvents).values({ bookingId: row.id, actorId, event: to });
  await audit(`booking.${to}`, { actorId, targetType: "booking", targetId: row.id, metadata: { from: row.status }, tx });
  await syncEarning(tx, row.id);
  return next;
}
/** A stranger gets "not found", so the answer does not reveal that the booking exists. */
function partyOf(row: Booking, actor: Actor): "seeker" | "mentor" {
  if (row.seekerId === actor.id) return "seeker";
  if (row.mentorId === actor.id) return "mentor";
  throw new AppError("not_found");
}
const other = (row: Booking, id: string) => (row.seekerId === id ? row.mentorId : row.seekerId);
const href = (id: string) => `/bookings/${id}`;

export async function requestBooking(actor: Actor, input: { mentorId: string; startsAt: Date; description: string }) {
  assertInGoodStanding(actor);
  if (input.mentorId === actor.id) throw new AppError("own_profile");
  const mp = schema.mentorProfiles;
  const [m] = await db.select({ p: mp }).from(mp).innerJoin(schema.users, eq(schema.users.id, mp.userId)).where(and(eq(mp.userId, input.mentorId), listed()));
  if (!m || m.p.priceMinor === null) throw new AppError("mentor_unavailable");
  if (await isBlockedBetween(actor.id, input.mentorId)) throw new AppError("blocked");
  const open = await db.select({ id: b.id, mentorId: b.mentorId, startsAt: b.startsAt }).from(b).where(and(eq(b.seekerId, actor.id), eq(b.status, "requested")));
  if (open.length >= MAX_OPEN_REQUESTS) throw new AppError("too_many_requests_open");
  if (open.some((o) => o.mentorId === input.mentorId && o.startsAt.getTime() === input.startsAt.getTime())) throw new AppError("already_pending");
  const slots = await slotsForMentor(input.mentorId, 60);
  if (!slots.some((s) => s.getTime() === input.startsAt.getTime())) throw new AppError("slot_unavailable");
  await guardText(actor, "booking", [input.description]);
  // Price, commission and length are copied here from our own records. Nothing sent by the browser can change them.
  const row = await db.transaction(async (tx) => {
    const feeBps = await currentCommissionBps(tx);
    const [row] = await tx.insert(b).values({
      seekerId: actor.id, mentorId: input.mentorId, description: input.description, startsAt: input.startsAt,
      endsAt: new Date(input.startsAt.getTime() + m.p.sessionMinutes * 60_000), durationMinutes: m.p.sessionMinutes,
      priceMinor: m.p.priceMinor!, feeMinor: platformFee(m.p.priceMinor!, feeBps), feeBps, currency: m.p.currency,
      paymentStatus: m.p.priceMinor === 0 ? "not_required" : "unpaid",
    }).returning();
    await tx.insert(schema.bookingParticipants).values([{ bookingId: row.id, userId: actor.id, role: "seeker" }, { bookingId: row.id, userId: input.mentorId, role: "mentor" }]);
    await tx.insert(schema.bookingEvents).values({ bookingId: row.id, actorId: actor.id, event: "requested" });
    await audit("booking.requested", { actorId: actor.id, targetType: "booking", targetId: row.id, tx });
    return row;
  });
  await notify(row.mentorId, "booking_requested", { name: actor.displayName }, href(row.id));
  return row;
}

export async function respondToBooking(actor: Actor, id: string, accept: boolean, reason?: string) {
  assertRole(actor, "mentor");
  if (accept) assertInGoodStanding(actor);
  await guardText(actor, "booking", [reason]);
  let row: Booking;
  try {
    row = await db.transaction(async (tx) => {
      const cur = await lockBooking(tx, id);
      if (partyOf(cur, actor) !== "mentor") throw new AppError("forbidden");
      if (!accept) return moveBooking(tx, cur, "declined", actor.id, { declineReason: reason });
      if (cur.startsAt.getTime() < Date.now()) throw new AppError("slot_unavailable");
      if (cur.priceMinor > 0) return moveBooking(tx, cur, "accepted", actor.id);
      return moveBooking(tx, cur, "confirmed", actor.id, { meetingUrl: await mentorMeetingUrl(tx, actor.id) });
    });
  } catch (e) {
    if (pgCode(e) === "23P01") throw new AppError("slot_taken");
    throw e;
  }
  await notify(row.seekerId, row.status === "declined" ? "booking_declined" : row.status === "accepted" ? "booking_accepted" : "booking_confirmed", { name: actor.displayName }, href(id));
  return row;
}

export async function mentorMeetingUrl(tx: Tx, mentorId: string) {
  const [m] = await tx.select({ url: schema.mentorProfiles.meetingUrl }).from(schema.mentorProfiles).where(eq(schema.mentorProfiles.userId, mentorId));
  return meetingUrlFor(m?.url ?? null);
}

/** What a cancellation would mean right now. The screen shows it before anyone confirms. */
export function cancellationOutcome(row: Pick<Booking, "status" | "paymentStatus" | "startsAt">, by: "seeker" | "mentor" | "admin", now = Date.now()) {
  const allowed = ["requested", "accepted", "awaiting_payment", "confirmed"].includes(row.status) && (by === "admin" || row.startsAt.getTime() > now);
  const paid = row.paymentStatus === "paid";
  const refund = paid && (by !== "seeker" || row.startsAt.getTime() - now >= FREE_CANCEL_HOURS * HOUR);
  return { allowed, paid, refund };
}

export async function cancelBooking(actor: Actor, id: string, reason: string) {
  const admin = isAdmin(actor);
  await guardText(actor, "booking", [reason]);
  const { row, refund } = await db.transaction(async (tx) => {
    const cur = await lockBooking(tx, id);
    const by = cur.seekerId === actor.id ? "seeker" : cur.mentorId === actor.id ? "mentor" : admin ? "admin" : null;
    if (!by) throw new AppError("not_found");
    const o = cancellationOutcome(cur, by);
    if (!o.allowed) throw new AppError("invalid_transition");
    return { row: await moveBooking(tx, cur, "cancelled", actor.id, { cancelledBy: actor.id, cancelReason: reason, proposedStartsAt: null, proposedBy: null, ...(o.refund ? { paymentStatus: "refund_pending" as const } : {}) }), refund: o.refund };
  });
  await endCall(id);
  if (refund) await refundBooking(id, `cancelled: ${reason}`.slice(0, 200));
  for (const uid of [row.seekerId, row.mentorId]) if (uid !== actor.id) await notify(uid, "booking_cancelled", { name: actor.displayName }, href(id));
  return { refund };
}

const endCall = (id: string) => closeRoom(id).catch((e) => log.error("room.close_failed", e, { bookingId: id }));

export async function proposeReschedule(actor: Actor, id: string, startsAt: Date) {
  assertInGoodStanding(actor);
  const row = await db.transaction(async (tx) => {
    const cur = await lockBooking(tx, id);
    partyOf(cur, actor);
    if (!["requested", "accepted", "awaiting_payment", "confirmed"].includes(cur.status) || cur.startsAt.getTime() < Date.now()) throw new AppError("invalid_transition");
    const slots = await slotsForMentor(cur.mentorId, 60, new Date(), cur.id);
    if (!slots.some((s) => s.getTime() === startsAt.getTime())) throw new AppError("slot_unavailable");
    await tx.update(b).set({ proposedStartsAt: startsAt, proposedBy: actor.id }).where(eq(b.id, id));
    await tx.insert(schema.bookingEvents).values({ bookingId: id, actorId: actor.id, event: "reschedule_proposed" });
    return cur;
  });
  await notify(other(row, actor.id), "reschedule_proposed", { name: actor.displayName }, href(id));
}
export async function answerReschedule(actor: Actor, id: string, accept: boolean) {
  let row: Booking;
  try {
    row = await db.transaction(async (tx) => {
      const cur = await lockBooking(tx, id);
      partyOf(cur, actor);
      if (!cur.proposedStartsAt || !["requested", "accepted", "awaiting_payment", "confirmed"].includes(cur.status)) throw new AppError("invalid_transition");
      // The person who proposed may withdraw, but only the other person may accept.
      if (accept && cur.proposedBy === actor.id) throw new AppError("forbidden");
      if (accept && cur.proposedStartsAt.getTime() < Date.now()) throw new AppError("slot_unavailable");
      await tx.update(b).set({
        proposedStartsAt: null, proposedBy: null,
        ...(accept ? { startsAt: cur.proposedStartsAt, endsAt: new Date(cur.proposedStartsAt.getTime() + cur.durationMinutes * 60_000), reminderSentAt: null } : {}),
      }).where(eq(b.id, id));
      await tx.insert(schema.bookingEvents).values({ bookingId: id, actorId: actor.id, event: accept ? "reschedule_accepted" : "reschedule_declined" });
      return cur;
    });
  } catch (e) {
    if (pgCode(e) === "23P01") throw new AppError("slot_taken");
    throw e;
  }
  await notify(other(row, actor.id), accept ? "reschedule_accepted" : "reschedule_declined", { name: actor.displayName }, href(id));
}

export async function setMeetingUrl(actor: Actor, id: string, url: string) {
  if (roomsOnSite()) throw new AppError("invalid_transition");
  if (!isMeetingUrl(url)) throw new AppError("meeting_host");
  const row = await db.transaction(async (tx) => {
    const cur = await lockBooking(tx, id);
    if (partyOf(cur, actor) !== "mentor") throw new AppError("forbidden");
    if (!["accepted", "awaiting_payment", "confirmed"].includes(cur.status)) throw new AppError("invalid_transition");
    await tx.update(b).set({ meetingUrl: url }).where(eq(b.id, id));
    return cur;
  });
  if (row.status === "confirmed") await notify(row.seekerId, "meeting_updated", { name: actor.displayName }, href(id));
}

export async function completeBooking(actor: Actor, id: string) {
  const row = await db.transaction(async (tx) => {
    const cur = await lockBooking(tx, id);
    if (partyOf(cur, actor) !== "mentor") throw new AppError("forbidden");
    if (cur.endsAt.getTime() > Date.now()) throw new AppError("too_early");
    const next = await moveBooking(tx, cur, "completed", actor.id, { completedAt: new Date() });
    await countCompleted(tx, cur.mentorId);
    return next;
  });
  await notify(row.seekerId, "booking_completed", { name: actor.displayName }, href(id));
}
export async function countCompleted(tx: Tx, mentorId: string) {
  await tx.update(schema.mentorProfiles).set({
    sessionsCompleted: sql`(select count(*) from ${b} where ${b.mentorId} = ${mentorId} and ${b.status} = 'completed')`,
  }).where(eq(schema.mentorProfiles.userId, mentorId));
}

export const disputeOpen = (row: Pick<Booking, "status" | "startsAt" | "completedAt" | "paymentStatus">, now = Date.now()) =>
  row.paymentStatus === "paid" && ((row.status === "confirmed" && row.startsAt.getTime() <= now) ||
    (row.status === "completed" && !!row.completedAt && now - row.completedAt.getTime() <= DISPUTE_DAYS * DAY));

export async function openDispute(actor: Actor, id: string, reason: string) {
  const row = await db.transaction(async (tx) => {
    const cur = await lockBooking(tx, id);
    partyOf(cur, actor);
    if (!disputeOpen(cur)) throw new AppError("dispute_window_closed");
    const next = await moveBooking(tx, cur, "disputed", actor.id);
    await tx.insert(schema.disputes).values({ bookingId: id, openedBy: actor.id, reason, previousStatus: cur.status })
      .onConflictDoUpdate({ target: schema.disputes.bookingId, set: { openedBy: actor.id, reason, previousStatus: cur.status, status: "open", resolution: null, resolvedBy: null, resolvedAt: null } });
    await countCompleted(tx, cur.mentorId);
    return next;
  });
  await notify(other(row, actor.id), "dispute_opened", { name: actor.displayName }, href(id));
  await notifyAdmins(actor.displayName, "/admin/disputes");
}

export async function resolveDispute(admin: Actor, disputeId: string, outcome: "refund" | "release", resolution: string) {
  if (!isAdmin(admin)) throw new AppError("forbidden");
  const row = await db.transaction(async (tx) => {
    const [d] = await tx.select().from(schema.disputes).where(eq(schema.disputes.id, disputeId)).for("update");
    if (!d) throw new AppError("not_found");
    if (d.status !== "open") throw new AppError("invalid_transition");
    const cur = await lockBooking(tx, d.bookingId);
    await tx.update(schema.disputes).set({ status: outcome === "refund" ? "resolved_refund" : "resolved_release", resolution, resolvedBy: admin.id, resolvedAt: new Date() }).where(eq(schema.disputes.id, disputeId));
    await tx.insert(schema.adminActions).values({ adminId: admin.id, action: `dispute.${outcome}`, targetType: "booking", targetId: cur.id, reason: resolution });
    if (outcome === "release") {
      await moveBooking(tx, cur, "completed", admin.id, { completedAt: cur.completedAt ?? new Date() });
      await countCompleted(tx, cur.mentorId);
    } else {
      await tx.update(b).set({ paymentStatus: "refund_pending" }).where(eq(b.id, cur.id));
      await syncEarning(tx, cur.id);
    }
    return cur;
  });
  if (outcome === "refund") await refundBooking(row.id, "dispute resolved in favour of a refund");
  for (const uid of [row.seekerId, row.mentorId]) await notify(uid, "dispute_resolved", {}, href(row.id));
}

/* ---------- Reading ---------- */

const seekerP = alias(schema.profiles, "seeker_p"), mentorP = alias(schema.profiles, "mentor_p");
const withNames = () => db.select({ b, seekerName: seekerP.displayName, mentorName: mentorP.displayName, mentorSlug: schema.mentorProfiles.slug, seekerAvatar: seekerP.avatarFileId, mentorAvatar: mentorP.avatarFileId })
  .from(b).innerJoin(seekerP, eq(seekerP.userId, b.seekerId)).innerJoin(mentorP, eq(mentorP.userId, b.mentorId)).leftJoin(schema.mentorProfiles, eq(schema.mentorProfiles.userId, b.mentorId)).$dynamic();
export type BookingRow = Awaited<ReturnType<typeof withNames>>[number];

/** The meeting link only exists for the two people, and only once the session is confirmed. */
const redact = (r: BookingRow): BookingRow => (["confirmed", "completed", "disputed"].includes(r.b.status) ? r : { ...r, b: { ...r.b, meetingUrl: null } });

export async function listBookings(actor: Actor, as: "seeker" | "mentor", view: "requests" | "upcoming" | "past" | "all" = "all", limit = 100) {
  const now = new Date();
  const mine = as === "seeker" ? eq(b.seekerId, actor.id) : eq(b.mentorId, actor.id);
  const live = ["accepted", "awaiting_payment", "confirmed"] as BookingStatus[];
  const f = view === "requests" ? eq(b.status, "requested")
    : view === "upcoming" ? and(inArray(b.status, live), gte(b.endsAt, now))
    : view === "past" ? or(and(inArray(b.status, live), lt(b.endsAt, now)), inArray(b.status, ["completed", "cancelled", "declined", "disputed", "refunded"]))
    : undefined;
  const rows = await withNames().where(and(mine, f)).orderBy(view === "upcoming" || view === "requests" ? asc(b.startsAt) : desc(b.startsAt)).limit(limit);
  return rows.map(redact);
}

/** Completed sessions of the last 60 days that the seeker has not reviewed. */
export async function sessionsToReview(actor: Actor, limit: number) {
  return withNames().where(and(eq(b.seekerId, actor.id), eq(b.status, "completed"), gte(b.completedAt, new Date(Date.now() - 60 * DAY)), sql`not exists (select 1 from reviews where booking_id = ${b.id})`)).orderBy(desc(b.startsAt)).limit(limit);
}

export async function getBooking(actor: Actor, id: string) {
  const [row] = await withNames().where(eq(b.id, id));
  if (!row) throw new AppError("not_found");
  const role = partyOf(row.b, actor);
  const [events, [dispute], [review]] = await Promise.all([
    db.select().from(schema.bookingEvents).where(eq(schema.bookingEvents.bookingId, id)).orderBy(asc(schema.bookingEvents.createdAt)),
    db.select().from(schema.disputes).where(eq(schema.disputes.bookingId, id)),
    db.select().from(schema.reviews).where(eq(schema.reviews.bookingId, id)),
  ]);
  const r = role === "mentor" ? row : redact(row);
  return { ...r, role, events, dispute: dispute ?? null, review: review ?? null };
}

/* ---------- Scheduled work ---------- */

export async function runBookingJobs(now = new Date()) {
  const out = { reminders: 0, expired: 0, completed: 0 };
  const due = await db.update(b).set({ reminderSentAt: now }).where(and(eq(b.status, "confirmed"), sql`${b.reminderSentAt} is null`, gte(b.startsAt, now), lt(b.startsAt, new Date(now.getTime() + DAY)))).returning();
  for (const r of due) {
    for (const uid of [r.seekerId, r.mentorId]) await notify(uid, "booking_reminder", {}, href(r.id));
    out.reminders++;
  }
  const stale = await db.select({ id: b.id }).from(b).where(and(inArray(b.status, ["requested", "accepted", "awaiting_payment"]), lt(b.startsAt, now))).limit(500);
  for (const { id } of stale) {
    await db.transaction(async (tx) => {
      const cur = await lockBooking(tx, id);
      if (!["requested", "accepted", "awaiting_payment"].includes(cur.status)) return;
      await moveBooking(tx, cur, "cancelled", null, { cancelReason: "expired" });
      out.expired++;
    });
  }
  // The page leaves the room by itself at closing time. This also ends the call for a page that did not.
  const calls = roomsOnSite() ? await db.selectDistinct({ id: b.id }).from(b).innerJoin(schema.bookingParticipants, eq(schema.bookingParticipants.bookingId, b.id)).where(and(sql`${schema.bookingParticipants.lastJoinedAt} is not null`, lt(b.endsAt, new Date(now.getTime() - HOUR / 2)), gte(b.endsAt, new Date(now.getTime() - 3 * HOUR)))).limit(200) : [];
  for (const c of calls) await endCall(c.id);
  const ended = await db.select({ id: b.id }).from(b).where(and(eq(b.status, "confirmed"), lt(b.endsAt, new Date(now.getTime() - DAY)))).limit(500);
  for (const { id } of ended) {
    const row = await db.transaction(async (tx) => {
      const cur = await lockBooking(tx, id);
      if (cur.status !== "confirmed") return null;
      const next = await moveBooking(tx, cur, "completed", null, { completedAt: now });
      await countCompleted(tx, cur.mentorId);
      return next;
    });
    if (row) { out.completed++; await notify(row.seekerId, "booking_completed", {}, href(id)); }
  }
  return out;
}
