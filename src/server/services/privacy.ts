import { and, desc, eq, isNotNull, isNull, lt, ne, or, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { DAY } from "@/lib/time";
import { isAdmin, type Actor } from "../actor";
import { audit } from "../audit";
import { AppError } from "../errors";
import { notify, notifyAdmins } from "../notify";
import { deleteFile } from "./files";
import { liveBookingCount } from "./payments";

const pq = schema.privacyRequests;
export const DELETION_GRACE_DAYS = 14;
const ANSWER_DAYS = 30;

/** Everything we hold about the person that is theirs to see. Other people appear only by display name. */
export async function exportData(actor: Actor) {
  const id = actor.id, s = schema;
  const name = (col: unknown) => sql<string>`(select display_name from profiles where user_id = ${col})`;
  const [account] = await db.select({ id: s.users.id, name: s.users.name, email: s.users.email, emailVerified: s.users.emailVerified, status: s.users.status, createdAt: s.users.createdAt }).from(s.users).where(eq(s.users.id, id));
  const q = {
    profile: db.select().from(s.profiles).where(eq(s.profiles.userId, id)),
    roles: db.select().from(s.userRoles).where(eq(s.userRoles.userId, id)),
    preferences: db.select().from(s.seekerPreferences).where(eq(s.seekerPreferences.userId, id)),
    consents: db.select().from(s.consentRecords).where(eq(s.consentRecords.userId, id)),
    sessions: db.select({ createdAt: s.sessions.createdAt, ip: s.sessions.ipAddress, device: s.sessions.userAgent }).from(s.sessions).where(eq(s.sessions.userId, id)),
    mentorProfile: db.select({ headline: s.mentorProfiles.headline, bio: s.mentorProfiles.bio, languages: s.mentorProfiles.languages, yearsExperience: s.mentorProfiles.yearsExperience, priceMinor: s.mentorProfiles.priceMinor, currency: s.mentorProfiles.currency, sessionMinutes: s.mentorProfiles.sessionMinutes, meetingUrl: s.mentorProfiles.meetingUrl, published: s.mentorProfiles.published, payoutMethod: s.mentorProfiles.payoutMethod }).from(s.mentorProfiles).where(eq(s.mentorProfiles.userId, id)),
    experience: db.select().from(s.experienceRecords).where(eq(s.experienceRecords.mentorId, id)),
    portfolio: db.select().from(s.portfolioItems).where(eq(s.portfolioItems.mentorId, id)),
    evidence: db.select({ claim: s.verificationRequests.claim, status: s.verificationRequests.status, createdAt: s.verificationRequests.createdAt }).from(s.verificationRequests).where(eq(s.verificationRequests.mentorId, id)),
    files: db.select({ purpose: s.files.purpose, name: s.files.originalName, size: s.files.sizeBytes, createdAt: s.files.createdAt }).from(s.files).where(eq(s.files.ownerId, id)),
    bookings: db.select({ id: s.bookings.id, seeker: name(s.bookings.seekerId), mentor: name(s.bookings.mentorId), description: s.bookings.description, startsAt: s.bookings.startsAt, status: s.bookings.status, paymentStatus: s.bookings.paymentStatus, priceMinor: s.bookings.priceMinor, currency: s.bookings.currency }).from(s.bookings).where(or(eq(s.bookings.seekerId, id), eq(s.bookings.mentorId, id))),
    payments: db.select({ bookingId: s.payments.bookingId, provider: s.payments.provider, amountMinor: s.payments.amountMinor, currency: s.payments.currency, status: s.payments.status, createdAt: s.payments.createdAt }).from(s.payments).innerJoin(s.bookings, eq(s.bookings.id, s.payments.bookingId)).where(eq(s.bookings.seekerId, id)),
    payouts: db.select({ amountMinor: s.payouts.amountMinor, currency: s.payouts.currency, status: s.payouts.status, createdAt: s.payouts.createdAt }).from(s.payouts).where(eq(s.payouts.mentorId, id)),
    contactChecks: db.select({ place: s.moderationEvents.place, verdict: s.moderationEvents.verdict, text: s.moderationEvents.excerpt, status: s.moderationEvents.status, appeal: s.moderationEvents.appeal, answer: s.moderationEvents.reviewNote, createdAt: s.moderationEvents.createdAt }).from(s.moderationEvents).where(eq(s.moderationEvents.userId, id)),
    earnings: db.select({ bookingId: s.earnings.bookingId, grossMinor: s.earnings.grossMinor, commissionMinor: s.earnings.commissionMinor, netMinor: s.earnings.netMinor, currency: s.earnings.currency, status: s.earnings.status }).from(s.earnings).where(eq(s.earnings.mentorId, id)),
    messagesSent: db.select({ conversationId: s.messages.conversationId, body: s.messages.body, createdAt: s.messages.createdAt }).from(s.messages).where(eq(s.messages.senderId, id)),
    reviewsWritten: db.select({ mentor: name(s.reviews.mentorId), rating: s.reviews.rating, comment: s.reviews.comment, createdAt: s.reviews.createdAt }).from(s.reviews).where(eq(s.reviews.seekerId, id)),
    reviewsReceived: db.select({ rating: s.reviews.rating, comment: s.reviews.comment, createdAt: s.reviews.createdAt }).from(s.reviews).where(eq(s.reviews.mentorId, id)),
    savedMentors: db.select({ mentor: name(s.savedMentors.mentorId) }).from(s.savedMentors).where(eq(s.savedMentors.userId, id)),
    reportsMade: db.select({ reason: s.reports.reason, details: s.reports.details, status: s.reports.status, createdAt: s.reports.createdAt }).from(s.reports).where(eq(s.reports.reporterId, id)),
    supportTickets: db.select({ topic: s.supportTickets.topic, message: s.supportTickets.message, reply: s.supportTickets.reply, createdAt: s.supportTickets.createdAt }).from(s.supportTickets).where(eq(s.supportTickets.userId, id)),
    notifications: db.select({ type: s.notifications.type, createdAt: s.notifications.createdAt }).from(s.notifications).where(eq(s.notifications.userId, id)),
    privacyRequests: db.select({ kind: pq.kind, status: pq.status, createdAt: pq.createdAt }).from(pq).where(eq(pq.userId, id)),
  };
  const out: Record<string, unknown> = { exportedAt: new Date().toISOString(), account };
  for (const [k, v] of Object.entries(q)) out[k] = await v;
  await db.insert(pq).values({ userId: id, kind: "access", status: "completed", dueAt: new Date(), completedAt: new Date(), response: "download" });
  await audit("privacy.exported", { actorId: id, targetType: "user", targetId: id });
  return out;
}

export async function requestCorrection(actor: Actor, details: string) {
  const [open] = await db.select({ id: pq.id }).from(pq).where(and(eq(pq.userId, actor.id), eq(pq.kind, "correction"), eq(pq.status, "pending")));
  if (open) throw new AppError("already_pending");
  await db.insert(pq).values({ userId: actor.id, kind: "correction", details, dueAt: new Date(Date.now() + ANSWER_DAYS * DAY) });
  await audit("privacy.correction_requested", { actorId: actor.id, targetType: "user", targetId: actor.id });
  await notifyAdmins("privacy", "/admin/privacy");
}

/** The password is checked by the caller. The account is hidden at once and erased after the grace period. */
export async function requestDeletion(actor: Actor) {
  if (actor.roles.includes("admin")) throw new AppError("forbidden");
  if (await liveBookingCount(actor.id)) throw new AppError("has_live_bookings");
  const dueAt = new Date(Date.now() + DELETION_GRACE_DAYS * DAY);
  await db.transaction(async (tx) => {
    const [u] = await tx.select({ s: schema.users.status }).from(schema.users).where(eq(schema.users.id, actor.id)).for("update");
    if (u.s === "deletion_pending") throw new AppError("already_pending");
    await tx.update(schema.users).set({ status: "deletion_pending" }).where(eq(schema.users.id, actor.id));
    // Remembered so that cancelling the deletion cannot lift a restriction.
    await tx.insert(pq).values({ userId: actor.id, kind: "deletion", dueAt, details: u.s });
    await tx.update(schema.mentorProfiles).set({ published: false }).where(eq(schema.mentorProfiles.userId, actor.id));
    await audit("privacy.deletion_requested", { actorId: actor.id, targetType: "user", targetId: actor.id, tx });
  });
  await notify(actor.id, "privacy_updated", {}, "/settings");
  return dueAt;
}
export async function cancelDeletion(actor: Actor) {
  await db.transaction(async (tx) => {
    const [r] = await tx.update(pq).set({ status: "cancelled", completedAt: new Date() }).where(and(eq(pq.userId, actor.id), eq(pq.kind, "deletion"), eq(pq.status, "pending"))).returning();
    if (!r) throw new AppError("not_found");
    await tx.update(schema.users).set({ status: r.details === "restricted" ? "restricted" : "active" }).where(eq(schema.users.id, actor.id));
    await audit("privacy.deletion_cancelled", { actorId: actor.id, targetType: "user", targetId: actor.id, tx });
  });
}
export const privacyHistory = (userId: string) => db.select().from(pq).where(eq(pq.userId, userId)).orderBy(desc(pq.createdAt)).limit(20);

/** Erases personal data. Booking, payment and payout rows stay, without a name, because accounting rules require them. */
export async function eraseUser(userId: string) {
  if (await liveBookingCount(userId)) return false;
  const files = await db.select({ id: schema.files.id }).from(schema.files).where(eq(schema.files.ownerId, userId));
  await db.transaction(async (tx) => {
    const s = schema;
    await tx.update(s.users).set({ name: "Deleted user", email: `deleted-${userId}@deleted.invalid`, emailVerified: false, image: null, status: "deleted" }).where(eq(s.users.id, userId));
    await tx.update(s.profiles).set({ displayName: "Deleted user", country: null, avatarFileId: null, emailNotifications: false, reminderNotifications: false }).where(eq(s.profiles.userId, userId));
    await tx.delete(s.sessions).where(eq(s.sessions.userId, userId));
    await tx.delete(s.accounts).where(eq(s.accounts.userId, userId));
    await tx.delete(s.seekerPreferences).where(eq(s.seekerPreferences.userId, userId));
    await tx.delete(s.mentorProfiles).where(eq(s.mentorProfiles.userId, userId)); // cascades to skills, experience, portfolio, availability, evidence
    await tx.delete(s.savedMentors).where(eq(s.savedMentors.userId, userId));
    await tx.delete(s.notifications).where(eq(s.notifications.userId, userId));
    await tx.delete(s.blocks).where(or(eq(s.blocks.blockerId, userId), eq(s.blocks.blockedId, userId)));
    await tx.delete(s.aiInteractions).where(eq(s.aiInteractions.userId, userId));
    await tx.delete(s.moderationEvents).where(eq(s.moderationEvents.userId, userId));
    await tx.update(s.messages).set({ body: "" }).where(eq(s.messages.senderId, userId));
    await tx.update(s.bookings).set({ description: "", meetingUrl: null }).where(eq(s.bookings.seekerId, userId));
    await tx.update(s.supportTickets).set({ name: "Deleted user", email: "", message: "", reply: null }).where(eq(s.supportTickets.userId, userId));
    await tx.update(pq).set({ status: "completed", completedAt: new Date(), details: null }).where(and(eq(pq.userId, userId), eq(pq.kind, "deletion"), eq(pq.status, "pending")));
    await audit("privacy.erased", { targetType: "user", targetId: userId, tx });
  });
  for (const f of files) await deleteFile(f.id);
  return true;
}

export async function answerCorrection(admin: Actor, id: string, done: boolean, response: string) {
  if (!isAdmin(admin)) throw new AppError("forbidden");
  const [r] = await db.update(pq).set({ status: done ? "completed" : "rejected", response, handledBy: admin.id, completedAt: new Date() }).where(and(eq(pq.id, id), eq(pq.kind, "correction"), eq(pq.status, "pending"))).returning();
  if (!r) throw new AppError("not_found");
  await db.insert(schema.adminActions).values({ adminId: admin.id, action: `privacy.${done ? "corrected" : "rejected"}`, targetType: "user", targetId: r.userId, reason: response });
  await notify(r.userId, "privacy_updated", {}, "/settings");
}

/** Retention, in days. The privacy policy states the same numbers: change both together. */
export const RETENTION = { notifications: 180, auditLogs: 365, aiInteractions: 90, evidenceAfterReview: 90, closedTickets: 730, contactChecks: 180 };

export async function runPrivacyJobs(now = new Date()) {
  const ago = (d: number) => new Date(now.getTime() - d * DAY);
  const due = await db.select({ userId: pq.userId }).from(pq).where(and(eq(pq.kind, "deletion"), eq(pq.status, "pending"), lt(pq.dueAt, now)));
  let erased = 0;
  for (const d of due) if (await eraseUser(d.userId)) erased++;
  const vr = schema.verificationRequests;
  const old = await db.select({ f: vr.fileId }).from(vr).where(and(isNotNull(vr.fileId), isNotNull(vr.reviewedAt), lt(vr.reviewedAt, ago(RETENTION.evidenceAfterReview))));
  for (const o of old) await deleteFile(o.f!);
  await db.delete(schema.notifications).where(lt(schema.notifications.createdAt, ago(RETENTION.notifications)));
  await db.delete(schema.auditLogs).where(lt(schema.auditLogs.createdAt, ago(RETENTION.auditLogs)));
  await db.delete(schema.aiInteractions).where(lt(schema.aiInteractions.createdAt, ago(RETENTION.aiInteractions)));
  await db.delete(schema.moderationEvents).where(and(ne(schema.moderationEvents.status, "open"), lt(schema.moderationEvents.createdAt, ago(RETENTION.contactChecks))));
  await db.delete(schema.moderationEvents).where(and(eq(schema.moderationEvents.status, "open"), isNull(schema.moderationEvents.appeal), lt(schema.moderationEvents.createdAt, ago(RETENTION.contactChecks))));
  await db.delete(schema.supportTickets).where(and(eq(schema.supportTickets.status, "closed"), lt(schema.supportTickets.updatedAt, ago(RETENTION.closedTickets))));
  await db.delete(schema.sessions).where(lt(schema.sessions.expiresAt, now));
  await db.delete(schema.verifications).where(lt(schema.verifications.expiresAt, now));
  await db.delete(schema.rateLimits).where(lt(schema.rateLimits.resetAt, now));
  return { erased, evidenceRemoved: old.length };
}
