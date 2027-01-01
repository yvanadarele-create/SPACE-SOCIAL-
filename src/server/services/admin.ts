import { and, asc, count, desc, eq, ilike, inArray, or, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db, schema } from "@/db";
import { slugify } from "@/lib/text";
import { isAdmin, type Actor } from "../actor";
import { audit } from "../audit";
import { AppError, pgCode } from "../errors";
import { notify } from "../notify";
import { moderationQueue } from "./moderation";
import { refreshVerified } from "./mentors";
import { refreshRating } from "./trust";

const s = schema;
export const ADMIN_PAGE = 25;
const offset = (page = 1) => (Math.max(1, page) - 1) * ADMIN_PAGE;

async function pagesOf(table: Parameters<ReturnType<typeof db.select>["from"]>[0], where?: SQL) {
  const [{ n }] = (await db.select({ n: count() }).from(table as typeof s.users).where(where)) as { n: number }[];
  return Math.max(1, Math.ceil(n / ADMIN_PAGE));
}

/** First line of every function in this file. */
function guard(actor: Actor) {
  if (!isAdmin(actor)) throw new AppError("forbidden");
}
async function act(admin: Actor, action: string, targetType: string, targetId: string, reason?: string) {
  await db.insert(s.adminActions).values({ adminId: admin.id, action, targetType, targetId, reason });
  await audit(`admin.${action}`, { actorId: admin.id, targetType, targetId });
}

export async function overview(actor: Actor) {
  guard(actor);
  const one = async (q: Promise<{ n: number }[]>) => (await q)[0].n;
  const c = (t: Parameters<ReturnType<typeof db.select>["from"]>[0], w?: SQL) => one(db.select({ n: count() }).from(t as typeof s.users).where(w) as unknown as Promise<{ n: number }[]>);
  const [users, mentors, sessions, applications, verification, reports, disputes, privacy, support, payouts, refunds, moderation] = await Promise.all([
    c(s.users, eq(s.users.status, "active")), c(s.mentorProfiles, eq(s.mentorProfiles.published, true)), c(s.bookings, eq(s.bookings.status, "completed")),
    c(s.mentorProfiles, eq(s.mentorProfiles.applicationStatus, "submitted")), c(s.verificationRequests, eq(s.verificationRequests.status, "pending")), c(s.reports, eq(s.reports.status, "open")),
    c(s.disputes, eq(s.disputes.status, "open")), c(s.privacyRequests, eq(s.privacyRequests.status, "pending")), c(s.supportTickets, eq(s.supportTickets.status, "open")),
    c(s.payouts, inArray(s.payouts.status, ["requested", "processing"])), c(s.refunds, eq(s.refunds.status, "failed")), moderationQueue(),
  ]);
  return { totals: { users, mentors, sessions }, queues: { applications, verification, moderation, reports, disputes, privacy, support, transactions: payouts + refunds } };
}

export async function listUsers(actor: Actor, input: { q?: string; status?: string; page?: number }) {
  guard(actor);
  const like = input.q ? `%${input.q.replace(/[%_\\]/g, "\\$&")}%` : null;
  const where = and(like ? or(ilike(s.users.email, like), ilike(s.profiles.displayName, like)) : undefined, input.status ? eq(s.users.status, input.status as "active") : undefined);
  const rows = await db.select({ id: s.users.id, email: s.users.email, name: s.profiles.displayName, status: s.users.status, createdAt: s.users.createdAt, roles: sql<string[]>`array(select role::text from user_roles where user_id = ${s.users.id} order by role)` })
    .from(s.users).innerJoin(s.profiles, eq(s.profiles.userId, s.users.id)).where(where).orderBy(desc(s.users.createdAt)).limit(ADMIN_PAGE).offset(offset(input.page));
  const [{ n }] = await db.select({ n: count() }).from(s.users).innerJoin(s.profiles, eq(s.profiles.userId, s.users.id)).where(where);
  return { rows, pages: Math.max(1, Math.ceil(n / ADMIN_PAGE)), total: n };
}
export async function getUser(actor: Actor, id: string) {
  guard(actor);
  const [u] = await db.select({ u: s.users, p: s.profiles, m: s.mentorProfiles }).from(s.users).innerJoin(s.profiles, eq(s.profiles.userId, s.users.id)).leftJoin(s.mentorProfiles, eq(s.mentorProfiles.userId, s.users.id)).where(eq(s.users.id, id));
  if (!u) throw new AppError("not_found");
  const [roles, actions, reports, [{ n: bookings }]] = await Promise.all([
    db.select({ r: s.userRoles.role }).from(s.userRoles).where(eq(s.userRoles.userId, id)),
    db.select().from(s.adminActions).where(eq(s.adminActions.targetId, id)).orderBy(desc(s.adminActions.createdAt)).limit(20),
    db.select().from(s.reports).where(eq(s.reports.targetUserId, id)).orderBy(desc(s.reports.createdAt)).limit(20),
    db.select({ n: count() }).from(s.bookings).where(or(eq(s.bookings.seekerId, id), eq(s.bookings.mentorId, id))),
  ]);
  await audit("admin.user_viewed", { actorId: actor.id, targetType: "user", targetId: id });
  return { ...u, roles: roles.map((r) => r.r), actions, reports, bookings };
}

/** Always a person's decision, always with a reason, always recorded. */
export async function setUserStatus(admin: Actor, id: string, status: "active" | "restricted" | "suspended", reason: string) {
  guard(admin);
  if (!reason.trim()) throw new AppError("reason_required");
  const [target] = await db.select({ status: s.users.status, admin: sql<boolean>`exists(select 1 from user_roles where user_id = ${s.users.id} and role = 'admin')` }).from(s.users).where(eq(s.users.id, id));
  if (!target) throw new AppError("not_found");
  if (id === admin.id || target.admin) throw new AppError("forbidden");
  if (target.status === "deleted" || target.status === "deletion_pending") throw new AppError("invalid_transition");
  await db.update(s.users).set({ status }).where(eq(s.users.id, id));
  if (status === "suspended") await db.delete(s.sessions).where(eq(s.sessions.userId, id));
  await act(admin, `user.${status}`, "user", id, reason);
  await notify(id, "account_status", {}, "/help");
}

export async function listApplications(actor: Actor, page = 1) {
  guard(actor);
  const rows = await db.select({ m: s.mentorProfiles, name: s.profiles.displayName, country: s.profiles.country, joined: s.users.createdAt }).from(s.mentorProfiles)
    .innerJoin(s.profiles, eq(s.profiles.userId, s.mentorProfiles.userId)).innerJoin(s.users, eq(s.users.id, s.mentorProfiles.userId))
    .where(eq(s.mentorProfiles.applicationStatus, "submitted")).orderBy(asc(s.mentorProfiles.submittedAt)).limit(ADMIN_PAGE).offset(offset(page));
  return { rows, pages: await pagesOf(s.mentorProfiles, eq(s.mentorProfiles.applicationStatus, "submitted")) };
}
export async function decideApplication(admin: Actor, mentorId: string, approve: boolean, note?: string) {
  guard(admin);
  if (!approve && !note?.trim()) throw new AppError("reason_required");
  const [r] = await db.update(s.mentorProfiles).set(approve ? { applicationStatus: "approved", approvedAt: new Date(), published: true, applicationNote: null } : { applicationStatus: "rejected", published: false, applicationNote: note })
    .where(and(eq(s.mentorProfiles.userId, mentorId), eq(s.mentorProfiles.applicationStatus, "submitted"))).returning();
  if (!r) throw new AppError("not_found");
  await act(admin, approve ? "application.approved" : "application.rejected", "user", mentorId, note);
  await notify(mentorId, approve ? "application_approved" : "application_rejected", {}, "/mentor/profile");
}

export async function listVerification(actor: Actor, page = 1) {
  guard(actor);
  const v = s.verificationRequests;
  const rows = await db.select({ v, name: s.profiles.displayName, slug: s.mentorProfiles.slug, recordTitle: s.experienceRecords.title, recordOrg: s.experienceRecords.organization, fileName: s.files.originalName }).from(v)
    .innerJoin(s.profiles, eq(s.profiles.userId, v.mentorId)).innerJoin(s.mentorProfiles, eq(s.mentorProfiles.userId, v.mentorId)).leftJoin(s.experienceRecords, eq(s.experienceRecords.id, v.experienceId)).leftJoin(s.files, eq(s.files.id, v.fileId))
    .where(eq(v.status, "pending")).orderBy(asc(v.createdAt)).limit(ADMIN_PAGE).offset(offset(page));
  return { rows, pages: await pagesOf(s.verificationRequests, eq(v.status, "pending")) };
}
export async function decideVerification(admin: Actor, id: string, approve: boolean, note?: string) {
  guard(admin);
  if (!approve && !note?.trim()) throw new AppError("reason_required");
  const v = s.verificationRequests;
  const row = await db.transaction(async (tx) => {
    const [r] = await tx.update(v).set({ status: approve ? "approved" : "rejected", reviewerId: admin.id, reviewNote: note ?? null, reviewedAt: new Date() }).where(and(eq(v.id, id), eq(v.status, "pending"))).returning();
    if (!r) throw new AppError("not_found");
    if (r.mentorId === admin.id) throw new AppError("forbidden");
    if (approve && r.experienceId) await tx.update(s.experienceRecords).set({ verifiedAt: new Date() }).where(eq(s.experienceRecords.id, r.experienceId));
    await refreshVerified(tx, r.mentorId);
    return r;
  });
  await act(admin, approve ? "verification.approved" : "verification.rejected", "user", row.mentorId, note);
  await notify(row.mentorId, approve ? "verification_approved" : "verification_rejected", {}, "/mentor/profile");
}

export async function listReports(actor: Actor, status: "open" | "resolved" | "dismissed" = "open", page = 1) {
  guard(actor);
  const target = alias(s.profiles, "target");
  const reporter = alias(s.profiles, "reporter");
  const rows = await db.select({ r: s.reports, target: target.displayName, reporter: reporter.displayName }).from(s.reports).leftJoin(target, eq(target.userId, s.reports.targetUserId)).leftJoin(reporter, eq(reporter.userId, s.reports.reporterId))
    .where(eq(s.reports.status, status)).orderBy(desc(s.reports.severity), asc(s.reports.createdAt)).limit(ADMIN_PAGE).offset(offset(page));
  return { rows, pages: await pagesOf(s.reports, eq(s.reports.status, status)) };
}
export async function resolveReport(admin: Actor, id: string, outcome: "resolved" | "dismissed", resolution: string, hideReview = false) {
  guard(admin);
  const [r] = await db.update(s.reports).set({ status: outcome, resolution, resolvedBy: admin.id, resolvedAt: new Date() }).where(and(eq(s.reports.id, id), eq(s.reports.status, "open"))).returning();
  if (!r) throw new AppError("not_found");
  if (hideReview && r.targetType === "review") {
    const [v] = await db.update(s.reviews).set({ hidden: true }).where(eq(s.reviews.id, r.targetId)).returning();
    if (v) await refreshRating(db, v.mentorId);
  }
  await act(admin, `report.${outcome}`, r.targetType, r.targetId, resolution);
}

export async function listDisputes(actor: Actor, page = 1) {
  guard(actor);
  const a = alias(s.profiles, "a"), b = alias(s.profiles, "b"), o = alias(s.profiles, "o");
  const rows = await db.select({ d: s.disputes, b: s.bookings, seeker: a.displayName, mentor: b.displayName, openedBy: o.displayName }).from(s.disputes).innerJoin(s.bookings, eq(s.bookings.id, s.disputes.bookingId))
    .innerJoin(a, eq(a.userId, s.bookings.seekerId)).innerJoin(b, eq(b.userId, s.bookings.mentorId)).innerJoin(o, eq(o.userId, s.disputes.openedBy))
    .orderBy(sql`${s.disputes.status} <> 'open'`, asc(s.disputes.createdAt)).limit(ADMIN_PAGE).offset(offset(page));
  return { rows, pages: await pagesOf(s.disputes) };
}
export async function listAllBookings(actor: Actor, page = 1, status?: string) {
  guard(actor);
  const a = alias(s.profiles, "a"), b = alias(s.profiles, "b");
  const where = status && (s.bookingStatus.enumValues as readonly string[]).includes(status) ? eq(s.bookings.status, status as "requested") : undefined;
  const rows = await db.select({ id: s.bookings.id, seeker: a.displayName, mentor: b.displayName, startsAt: s.bookings.startsAt, status: s.bookings.status, paymentStatus: s.bookings.paymentStatus, priceMinor: s.bookings.priceMinor, currency: s.bookings.currency })
    .from(s.bookings).innerJoin(a, eq(a.userId, s.bookings.seekerId)).innerJoin(b, eq(b.userId, s.bookings.mentorId)).where(where).orderBy(desc(s.bookings.startsAt)).limit(ADMIN_PAGE).offset(offset(page));
  const [{ n }] = await db.select({ n: count() }).from(s.bookings).where(where);
  return { rows, pages: Math.max(1, Math.ceil(n / ADMIN_PAGE)) };
}
export async function listTransactions(actor: Actor, page = 1) {
  guard(actor);
  const m = alias(s.profiles, "m");
  const [payments, payouts] = await Promise.all([
    db.select({ p: s.payments, refundStatus: sql<string | null>`(select status from refunds where payment_id = ${s.payments.id} order by created_at desc limit 1)`, canRefund: sql<boolean>`${s.bookings.paymentStatus} = 'paid' and ${s.bookings.status} in ('completed', 'cancelled') and not exists (select 1 from earnings where booking_id = ${s.bookings.id} and status in ('in_payout', 'paid'))` }).from(s.payments).innerJoin(s.bookings, eq(s.bookings.id, s.payments.bookingId)).orderBy(desc(s.payments.createdAt)).limit(ADMIN_PAGE).offset(offset(page)),
    db.select({ o: s.payouts, mentor: m.displayName }).from(s.payouts).innerJoin(m, eq(m.userId, s.payouts.mentorId)).orderBy(sql`${s.payouts.status} in ('paid','failed')`, asc(s.payouts.createdAt)).limit(50),
  ]);
  const [{ n }] = await db.select({ n: count() }).from(s.payments);
  return { payments, payouts, pages: Math.max(1, Math.ceil(n / ADMIN_PAGE)) };
}

export async function listCategories(actor: Actor) {
  guard(actor);
  return db.select({ c: s.expertiseCategories, mentors: sql<number>`(select count(*)::int from mentor_categories where category_id = ${s.expertiseCategories.id})` }).from(s.expertiseCategories).orderBy(asc(s.expertiseCategories.sortOrder), asc(s.expertiseCategories.slug));
}
export async function saveCategory(admin: Actor, input: { id?: string; name: Record<string, string>; description: Record<string, string>; keywords: string[]; sortOrder: number; active: boolean }) {
  guard(admin);
  const { id, ...row } = input;
  try {
    const [r] = id ? await db.update(s.expertiseCategories).set(row).where(eq(s.expertiseCategories.id, id)).returning()
      : await db.insert(s.expertiseCategories).values({ ...row, slug: slugify(row.name.en) }).returning();
    if (!r) throw new AppError("not_found");
    await act(admin, id ? "category.updated" : "category.created", "category", r.id);
  } catch (e) {
    if (pgCode(e) === "23505") throw new AppError("in_use");
    throw e;
  }
}

export async function listPrivacy(actor: Actor, page = 1) {
  guard(actor);
  const pq = s.privacyRequests;
  const rows = await db.select({ r: pq, name: s.profiles.displayName }).from(pq).innerJoin(s.profiles, eq(s.profiles.userId, pq.userId)).orderBy(sql`${pq.status} <> 'pending'`, asc(pq.dueAt)).limit(ADMIN_PAGE).offset(offset(page));
  return { rows, pages: await pagesOf(pq) };
}
export async function listTickets(actor: Actor, status: "open" | "closed" = "open", page = 1) {
  guard(actor);
  const rows = await db.select().from(s.supportTickets).where(eq(s.supportTickets.status, status)).orderBy(asc(s.supportTickets.createdAt)).limit(ADMIN_PAGE).offset(offset(page));
  return { rows, pages: await pagesOf(s.supportTickets, eq(s.supportTickets.status, status)) };
}
export async function answerTicket(admin: Actor, id: string, reply: string) {
  guard(admin);
  const [t] = await db.update(s.supportTickets).set({ status: "closed", reply, handledBy: admin.id }).where(and(eq(s.supportTickets.id, id), eq(s.supportTickets.status, "open"))).returning();
  if (!t) throw new AppError("not_found");
  await act(admin, "ticket.answered", "ticket", id);
  if (t.userId) await notify(t.userId, "support_reply", {}, "/help#requests");
  else {
    const { sendEmail } = await import("../adapters/email");
    await sendEmail({ to: t.email, subject: `Space Social: ${t.topic}`, text: reply });
  }
}
export async function listAudit(actor: Actor, page = 1, event?: string) {
  guard(actor);
  const where = event ? ilike(s.auditLogs.event, `${event.replace(/[%_\\]/g, "\\$&")}%`) : undefined;
  const rows = await db.select({ a: s.auditLogs, actor: s.profiles.displayName }).from(s.auditLogs).leftJoin(s.profiles, eq(s.profiles.userId, s.auditLogs.actorId)).where(where).orderBy(desc(s.auditLogs.createdAt)).limit(50).offset((Math.max(1, page) - 1) * 50);
  const [{ n }] = await db.select({ n: count() }).from(s.auditLogs).where(where);
  return { rows, pages: Math.max(1, Math.ceil(n / 50)) };
}
