import { and, avg, count, desc, eq, sql } from "drizzle-orm";
import { db, schema, type Executor } from "@/db";
import { assertInGoodStanding, type Actor } from "../actor";
import { assessText } from "../ai/safety";
import { audit } from "../audit";
import { AppError, pgCode } from "../errors";
import { notify, notifyAdmins } from "../notify";

const rv = schema.reviews, rp = schema.reports;

export async function leaveReview(actor: Actor, input: { bookingId: string; rating: number; comment: string }) {
  assertInGoodStanding(actor);
  const [b] = await db.select().from(schema.bookings).where(eq(schema.bookings.id, input.bookingId));
  if (!b || b.seekerId !== actor.id) throw new AppError("not_found");
  if (b.status !== "completed") throw new AppError("not_reviewable");
  try {
    await db.transaction(async (tx) => {
      await tx.insert(rv).values({ ...input, seekerId: actor.id, mentorId: b.mentorId });
      await refreshRating(tx, b.mentorId);
    });
  } catch (e) {
    if (pgCode(e) === "23505") throw new AppError("already_reviewed");
    throw e;
  }
  await notify(b.mentorId, "review_received", { name: actor.displayName }, "/mentor/reviews");
}
export async function refreshRating(tx: Executor, mentorId: string) {
  const [r] = await tx.select({ a: avg(rv.rating), n: count() }).from(rv).where(and(eq(rv.mentorId, mentorId), eq(rv.hidden, false)));
  await tx.update(schema.mentorProfiles).set({ ratingAvg100: Math.round(Number(r.a ?? 0) * 100), ratingCount: r.n }).where(eq(schema.mentorProfiles.userId, mentorId));
}
export const reviewsBy = (userId: string) => db.select({ r: rv, other: schema.profiles.displayName }).from(rv).innerJoin(schema.profiles, eq(schema.profiles.userId, rv.mentorId)).where(eq(rv.seekerId, userId)).orderBy(desc(rv.createdAt)).limit(100);
export const reviewsFor = (userId: string) => db.select({ r: rv, other: schema.profiles.displayName }).from(rv).innerJoin(schema.profiles, eq(schema.profiles.userId, rv.seekerId)).where(eq(rv.mentorId, userId)).orderBy(desc(rv.createdAt)).limit(100);

export const REPORT_REASONS = ["harassment", "threats", "fraud", "impersonation", "discrimination", "false_claims", "privacy", "other"] as const;

/** The reported text is copied into the report. Administrators see that excerpt, not the whole conversation. */
export async function createReport(actor: Actor, input: { targetType: "user" | "message" | "review"; targetId: string; reason: string; details?: string }) {
  let targetUserId: string, excerpt: string | null = null;
  if (input.targetType === "message") {
    const [m] = await db.select({ m: schema.messages }).from(schema.messages)
      .innerJoin(schema.conversationMembers, and(eq(schema.conversationMembers.conversationId, schema.messages.conversationId), eq(schema.conversationMembers.userId, actor.id))).where(eq(schema.messages.id, input.targetId));
    if (!m) throw new AppError("not_found");
    targetUserId = m.m.senderId; excerpt = m.m.body;
  } else if (input.targetType === "review") {
    const [r] = await db.select().from(rv).where(eq(rv.id, input.targetId));
    if (!r) throw new AppError("not_found");
    targetUserId = r.seekerId; excerpt = r.comment;
  } else {
    const [u] = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.id, input.targetId));
    if (!u) throw new AppError("not_found");
    targetUserId = u.id;
  }
  if (targetUserId === actor.id) throw new AppError("invalid_input");
  const [dup] = await db.select({ id: rp.id }).from(rp).where(and(eq(rp.reporterId, actor.id), eq(rp.targetId, input.targetId), eq(rp.status, "open")));
  if (dup) throw new AppError("already_pending");
  const severity = input.reason === "threats" ? 3 : ["harassment", "fraud", "discrimination"].includes(input.reason) ? 2 : 1;
  await db.insert(rp).values({ reporterId: actor.id, ...input, targetUserId, excerpt: excerpt?.slice(0, 1000), severity });
  await audit("report.created", { actorId: actor.id, targetType: input.targetType, targetId: input.targetId });
  await notifyAdmins("report", "/admin/reports");
}

/** The safety assistant only ever adds to the review queue. It cannot hide, block or suspend. */
export async function flagMessageIfUnsafe(messageId: string, senderId: string, body: string) {
  const found = assessText(body);
  if (!found) return;
  const [open] = await db.select({ n: sql<number>`count(*)::int` }).from(rp).where(and(eq(rp.automated, true), eq(rp.targetUserId, senderId), eq(rp.status, "open"), eq(rp.reason, found.reason)));
  if (open.n >= 3) return;
  await db.insert(rp).values({ targetType: "message", targetId: messageId, targetUserId: senderId, reason: found.reason, details: found.signal, excerpt: body.slice(0, 1000), automated: true, severity: found.severity });
  await audit("ai.safety_flag", { targetType: "message", targetId: messageId, metadata: { reason: found.reason, signal: found.signal } });
}

export async function createTicket(input: { userId?: string; name: string; email: string; topic: string; message: string; source?: "contact" | "assistant" }) {
  await db.insert(schema.supportTickets).values({ ...input, source: input.source ?? "contact" });
  await notifyAdmins("support", "/admin/support");
}
export const ticketsOf = (userId: string) => db.select().from(schema.supportTickets).where(eq(schema.supportTickets.userId, userId)).orderBy(desc(schema.supportTickets.createdAt)).limit(20);
