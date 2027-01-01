"use server";

import { APIError } from "better-auth/api";
import { revalidatePath } from "next/cache";
import { cookies, headers } from "next/headers";
import { getLocale } from "next-intl/server";
import { z } from "zod";
import { LOCALES } from "@/i18n/messages";
import { env } from "@/lib/env";
import { CURRENCIES, toMinor } from "@/lib/money";
import { REPORT_REASONS } from "@/lib/reasons";
import { action } from "@/server/action";
import { bookingAssistant, discoveryAssistant, onboardingAssistant, supportAssistant } from "@/server/ai/agents";
import { auth } from "@/server/auth";
import { audit } from "@/server/audit";
import { AppError } from "@/server/errors";
import { markNotificationsRead } from "@/server/notify";
import { rateLimit } from "@/server/rate-limit";
import * as account from "@/server/services/account";
import * as admin from "@/server/services/admin";
import * as blocks from "@/server/services/blocks";
import * as bookings from "@/server/services/bookings";
import * as commission from "@/server/services/commission";
import * as discovery from "@/server/services/discovery";
import * as files from "@/server/services/files";
import * as mentors from "@/server/services/mentors";
import * as messaging from "@/server/services/messaging";
import * as moderation from "@/server/services/moderation";
import * as payments from "@/server/services/payments";
import * as privacy from "@/server/services/privacy";
import * as room from "@/server/services/room";
import * as trust from "@/server/services/trust";

const id = z.uuid();
const text = (min: number, max: number) => z.string().min(min).max(max);
const maybe = (max: number) => z.string().max(max).optional();
const on = z.literal("on");
const flag = z.literal("on").optional().transform((v) => v === "on");
const httpsUrl = z.url({ protocol: /^https?$/, hostname: z.regexes.domain }).max(500);
const email = z.email().max(200).transform((s) => s.toLowerCase());
const password = text(10, 128);
const lang = z.string().regex(/^[a-z]{2,3}$/);
const refresh = () => revalidatePath("/", "layout");
const MIN = 60, HOUR = 3600;
/** Only a path on this site. Stops links that sign people in and then send them elsewhere. */
const safePath = (p?: string) => (p && /^\/(?![/\\])[\w\-/?=&%#.]*$/.test(p) ? p : undefined);

/* ---------- Sign-in ---------- */

const isApi = (e: unknown, code: string) => e instanceof APIError && ((e.body as { code?: string })?.code === code || (e.body as { message?: string })?.message === code);

async function sendVerification(address: string) {
  await auth().api.sendVerificationEmail({ body: { email: address, callbackURL: `${env().APP_URL}/verify-email` } });
}
export const signUp = action("sign-up", z.object({
  name: text(2, 60), email, password, intent: z.enum(["seeker", "mentor"]), timezone: text(1, 60).default("UTC"), terms: on, adult: on,
}), async (d) => {
  try {
    const r = await auth().api.signUpEmail({ body: { name: d.name, email: d.email, password: d.password }, headers: await headers() });
    await account.setupAccount(r.user.id, await getLocale(), d.timezone);
    await audit("auth.signed_up", { actorId: r.user.id, targetType: "user", targetId: r.user.id });
  } catch (e) {
    if (isApi(e, "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL") || isApi(e, "USER_ALREADY_EXISTS")) throw new AppError("email_in_use");
    throw e;
  }
  await sendVerification(d.email);
  return { to: d.intent === "mentor" ? "/onboarding?as=mentor" : "/onboarding" };
}, { public: true, limit: [10, HOUR] });

export const signIn = action("sign-in", z.object({ email, password: text(1, 128), next: maybe(300) }), async (d) => {
  await rateLimit(`sign-in-email:${d.email}`, 10, 15 * MIN);
  try {
    const r = await auth().api.signInEmail({ body: { email: d.email, password: d.password }, headers: await headers() });
    await audit("auth.signed_in", { actorId: r.user.id });
  } catch (e) {
    if (isApi(e, "account_suspended")) throw new AppError("account_suspended");
    if (e instanceof APIError) {
      await audit("auth.sign_in_failed");
      throw new AppError("invalid_credentials");
    }
    throw e;
  }
  return { to: safePath(d.next) ?? "/dashboard" };
}, { public: true, limit: [40, 15 * MIN] });

export const signOut = action("sign-out", z.object({}), async () => {
  await auth().api.signOut({ headers: await headers() });
  return { to: "/" };
}, { public: true });

export const forgotPassword = action("forgot", z.object({ email }), async (d) => {
  await rateLimit(`forgot-email:${d.email}`, 3, HOUR);
  // The answer is the same whether or not the address has an account.
  await auth().api.requestPasswordReset({ body: { email: d.email, redirectTo: `${env().APP_URL}/reset-password` } });
  return { message: "resetSent" };
}, { public: true, limit: [10, HOUR] });

export const resetPassword = action("reset", z.object({ token: text(10, 200), password }), async (d) => {
  try {
    await auth().api.resetPassword({ body: { newPassword: d.password, token: d.token } });
  } catch (e) {
    if (e instanceof APIError) throw new AppError("link_expired");
    throw e;
  }
  return { to: "/sign-in?reset=done" };
}, { public: true, limit: [10, HOUR] });

export const resendVerification = action("verify", z.object({}), async (_, actor) => {
  if (!actor.emailVerified) await sendVerification(actor.email);
  return { message: "verificationSent" };
}, { limit: [3, HOUR] });

async function checkPassword(pw: string) {
  try {
    await auth().api.verifyPassword({ body: { password: pw }, headers: await headers() });
  } catch (e) {
    if (e instanceof APIError) throw new AppError("wrong_password");
    throw e;
  }
}
export const changePassword = action("password", z.object({ current: text(1, 128), password }), async (d, actor) => {
  await checkPassword(d.current);
  await auth().api.changePassword({ body: { currentPassword: d.current, newPassword: d.password, revokeOtherSessions: true }, headers: await headers() });
  await audit("auth.password_changed", { actorId: actor.id, targetType: "user", targetId: actor.id });
  return { message: "passwordChanged" };
}, { limit: [8, HOUR] });
export const signOutEverywhere = action("sign-out-all", z.object({}), async () => {
  await auth().api.revokeOtherSessions({ headers: await headers() });
  return { message: "otherSessionsEnded" };
});

/* ---------- Account ---------- */

const preferences = z.object({
  categoryIds: z.array(id).max(10).default([]), languages: z.array(lang).max(12).default([]), goal: maybe(300),
  budget: z.coerce.number().min(0).max(10_000_000).optional(), currency: z.enum(CURRENCIES).optional(),
});
const toPreferences = (d: z.infer<typeof preferences>) => ({
  categoryIds: d.categoryIds, languages: d.languages, goal: d.goal, budgetMinor: d.budget && d.currency ? toMinor(d.budget, d.currency) : undefined, currency: d.budget ? d.currency : undefined,
});
export const finishOnboarding = action("onboarding", preferences, async (d, actor) => {
  await account.savePreferences(actor, toPreferences(d));
  return { to: "/seeker" };
});
export const savePreferences = action("preferences", preferences, async (d, actor) => {
  await account.savePreferences(actor, toPreferences(d));
  refresh();
  return { message: "saved" };
});
export const updateProfile = action("profile", z.object({ displayName: text(2, 60), country: maybe(60), timezone: text(1, 60), locale: z.enum(LOCALES) }), async (d, actor) => {
  await account.updateProfile(actor, d);
  refresh();
  return { message: "saved" };
});
export const updateNotifications = action("notification-settings", z.object({ emailNotifications: flag, reminderNotifications: flag }), async (d, actor) => {
  await account.updateNotificationSettings(actor, d);
  refresh();
  return { message: "saved" };
});
export const updateConsent = action("consent", z.object({ ai: flag, product: flag }), async (d, actor) => {
  if (d.ai !== (await account.hasConsent(actor.id, "ai_processing"))) await account.recordConsent(actor.id, "ai_processing", d.ai);
  if (d.product !== (await account.hasConsent(actor.id, "product_email"))) await account.recordConsent(actor.id, "product_email", d.product);
  refresh();
  return { message: "saved" };
});
const upload = z.instanceof(File);
export const uploadAvatar = action("avatar", z.object({ file: upload }), async (d, actor) => {
  await files.setAvatar(actor, d.file);
  refresh();
  return { message: "photoSaved" };
}, { limit: [20, HOUR] });
export const removeAvatar = action("avatar-remove", z.object({}), async (_, actor) => {
  await files.removeAvatar(actor);
  refresh();
  return { message: "photoRemoved" };
});
export const switchView = action("view", z.object({ view: z.enum(["seeker", "mentor"]) }), async (d, actor) => {
  if (d.view === "mentor" && !actor.roles.includes("mentor")) throw new AppError("forbidden");
  (await cookies()).set("space_view", d.view, { httpOnly: true, sameSite: "lax", secure: env().APP_URL.startsWith("https://"), maxAge: 31_536_000, path: "/" });
  return { to: `/${d.view}` };
});
export const becomeMentor = action("become-mentor", z.object({ mentorTerms: on }), async (_, actor) => {
  await mentors.becomeMentor(actor);
  await account.recordConsent(actor.id, "mentor_terms", true);
  (await cookies()).set("space_view", "mentor", { httpOnly: true, sameSite: "lax", secure: env().APP_URL.startsWith("https://"), maxAge: 31_536_000, path: "/" });
  return { to: "/mentor/profile" };
});
export const requestCorrection = action("correction", z.object({ details: text(10, 1000) }), async (d, actor) => {
  await privacy.requestCorrection(actor, d.details);
  refresh();
  return { message: "requestSent" };
}, { limit: [5, HOUR] });
export const requestDeletion = action("delete-account", z.object({ password: text(1, 128), understood: on }), async (d, actor) => {
  await checkPassword(d.password);
  await privacy.requestDeletion(actor);
  refresh();
  return { message: "deletionStarted" };
}, { limit: [5, HOUR] });
export const cancelDeletion = action("cancel-deletion", z.object({}), async (_, actor) => {
  await privacy.cancelDeletion(actor);
  refresh();
  return { message: "deletionCancelled" };
});
export const readNotifications = action("read-notifications", z.object({}), async (_, actor) => {
  await markNotificationsRead(actor.id);
  refresh();
  return { message: "allRead" };
});

/* ---------- Mentor profile ---------- */

const list = (max: number, each: number) => z.string().max(max * (each + 2)).optional().transform((s) => (s ?? "").split(",").map((x) => x.trim()).filter(Boolean)).pipe(z.array(text(2, each)).max(max));
export const saveMentorProfile = action("mentor-profile", z.object({
  headline: text(10, 120), bio: text(80, 3000), categoryIds: z.array(id).min(1).max(4).default([]), skills: list(15, 40).pipe(z.array(z.string()).min(1)),
  languages: z.array(lang).min(1).max(12).default([]), yearsExperience: z.coerce.number().int().min(0).max(70).optional(),
  price: z.coerce.number().min(0).max(10_000_000), currency: z.enum(CURRENCIES), sessionMinutes: z.coerce.number().int().pipe(z.union([z.literal(30), z.literal(45), z.literal(60), z.literal(90), z.literal(120)])),
  meetingUrl: httpsUrl.optional(), minNoticeHours: z.coerce.number().int().min(1).max(168),
}), async ({ price, ...d }, actor) => {
  await mentors.saveMentorProfile(actor, { ...d, priceMinor: toMinor(price, d.currency) });
  refresh();
  return { message: "profileSaved" };
});
const year = z.coerce.number().int().min(1940).max(2100).optional();
export const addExperience = action("experience", z.object({ kind: z.enum(["experience", "qualification", "achievement"]), title: text(3, 120), organization: maybe(120), description: maybe(600), startYear: year, endYear: year })
  .refine((d) => !d.startYear || !d.endYear || d.endYear >= d.startYear, { path: ["endYear"], params: { key: "yearOrder" } }), async (d, actor) => {
  await mentors.addExperience(actor, d);
  refresh();
  return { message: "added" };
});
export const removeExperience = action("experience-remove", z.object({ id }), async (d, actor) => {
  await mentors.removeExperience(actor, d.id);
  refresh();
  return { message: "removed" };
});
export const addPortfolio = action("portfolio", z.object({ title: text(3, 120), description: maybe(600), url: httpsUrl.optional() }), async (d, actor) => {
  await mentors.addPortfolio(actor, d);
  refresh();
  return { message: "added" };
});
export const removePortfolio = action("portfolio-remove", z.object({ id }), async (d, actor) => {
  await mentors.removePortfolio(actor, d.id);
  refresh();
  return { message: "removed" };
});
export const submitEvidence = action("evidence", z.object({ claim: text(5, 200), experienceId: id.optional(), evidenceUrl: httpsUrl.optional(), file: upload.optional() })
  .refine((d) => d.file || d.evidenceUrl, { path: ["file"], params: { key: "fileOrLink" } }), async (d, actor) => {
  const f = d.file ? await files.storeUpload(actor, d.file, "evidence") : null;
  try {
    await mentors.submitEvidence(actor, { claim: d.claim, experienceId: d.experienceId, evidenceUrl: d.evidenceUrl, fileId: f?.id });
  } catch (e) {
    if (f) await files.deleteFile(f.id);
    throw e;
  }
  refresh();
  return { message: "evidenceSent" };
}, { limit: [20, HOUR] });
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const saveAvailability = action("availability", z.object({
  windows: z.string().max(5000).transform((s, ctx) => { try { return JSON.parse(s) as unknown; } catch { ctx.addIssue({ code: "custom" }); return z.NEVER; } })
    .pipe(z.array(z.object({ weekday: z.number().int().min(1).max(7), start: clock, end: clock })).max(28)),
}), async (d, actor) => {
  await mentors.setAvailability(actor, d.windows);
  refresh();
  return { message: "availabilitySaved" };
});
const day = z.iso.date();
export const addDayOff = action("day-off", z.object({ day }), async (d, actor) => {
  await mentors.addDayOff(actor, d.day);
  refresh();
  return { message: "added" };
});
export const removeDayOff = action("day-off-remove", z.object({ day }), async (d, actor) => {
  await mentors.removeDayOff(actor, d.day);
  refresh();
  return { message: "removed" };
});
export const publishProfile = action("publish", z.object({}), async (_, actor) => {
  const r = await mentors.publishProfile(actor);
  refresh();
  return { message: r === "published" ? "published" : "submitted" };
});
export const unpublishProfile = action("unpublish", z.object({}), async (_, actor) => {
  await mentors.unpublishProfile(actor);
  refresh();
  return { message: "hidden" };
});
export const savePayoutDetails = action("payout-details", z.object({ method: z.enum(["mobile_money", "bank"]), details: text(6, 300), password: text(1, 128) }), async (d, actor) => {
  await checkPassword(d.password);
  await mentors.savePayoutDetails(actor, d);
  refresh();
  return { message: "saved" };
}, { limit: [8, HOUR] });
export const requestPayout = action("payout", z.object({ currency: z.enum(CURRENCIES) }), async (d, actor) => {
  await payments.requestPayout(actor, d.currency);
  refresh();
  return { message: "payoutRequested" };
}, { limit: [10, HOUR] });

/* ---------- Discovery, bookings, payments ---------- */

export const toggleSaved = action("save-mentor", z.object({ mentorId: id }), async (d, actor) => {
  const saved = await discovery.toggleSaved(actor, d.mentorId);
  refresh();
  return { message: saved ? "mentorSaved" : "mentorUnsaved" };
});
const when = z.iso.datetime().transform((s) => new Date(s));
export const requestBooking = action("booking", z.object({ mentorId: id, startsAt: when, description: text(20, 1500) }), async (d, actor) => {
  const b = await bookings.requestBooking(actor, d);
  return { to: `/bookings/${b.id}?new=1` };
}, { limit: [20, HOUR] });
export const acceptBooking = action("accept", z.object({ id }), async (d, actor) => {
  await bookings.respondToBooking(actor, d.id, true);
  refresh();
  return { message: "bookingAccepted" };
});
export const declineBooking = action("decline", z.object({ id, reason: maybe(500) }), async (d, actor) => {
  await bookings.respondToBooking(actor, d.id, false, d.reason);
  refresh();
  return { message: "bookingDeclined" };
});
export const cancelBooking = action("cancel", z.object({ id, reason: text(3, 500) }), async (d, actor) => {
  const r = await bookings.cancelBooking(actor, d.id, d.reason);
  refresh();
  return { message: r.refund ? "bookingCancelledRefund" : "bookingCancelled" };
});
export const proposeReschedule = action("reschedule", z.object({ id, startsAt: when }), async (d, actor) => {
  await bookings.proposeReschedule(actor, d.id, d.startsAt);
  refresh();
  return { message: "rescheduleSent" };
}, { limit: [20, HOUR] });
export const answerReschedule = action("reschedule-answer", z.object({ id, answer: z.enum(["accept", "decline"]) }), async (d, actor) => {
  await bookings.answerReschedule(actor, d.id, d.answer === "accept");
  refresh();
  return { message: d.answer === "accept" ? "rescheduleAccepted" : "rescheduleDeclined" };
});
export const setMeetingUrl = action("meeting", z.object({ id, url: httpsUrl }), async (d, actor) => {
  await bookings.setMeetingUrl(actor, d.id, d.url);
  refresh();
  return { message: "saved" };
});
export const enterRoom = action("room", z.object({ id }), async (d, actor) => ({ data: await room.enterRoom(actor, d.id) }), { limit: [30, 10 * MIN] });
export const completeBooking = action("complete", z.object({ id }), async (d, actor) => {
  await bookings.completeBooking(actor, d.id);
  refresh();
  return { message: "sessionCompleted" };
});
export const openDispute = action("dispute", z.object({ id, reason: text(20, 2000) }), async (d, actor) => {
  await bookings.openDispute(actor, d.id, d.reason);
  refresh();
  return { message: "disputeOpened" };
}, { limit: [5, HOUR] });
export const payBooking = action("pay", z.object({ id }), async (d, actor) => ({ to: await payments.startCheckout(actor, d.id) }), { limit: [20, HOUR] });
export const simulatePayment = action("test-pay", z.object({ reference: id, outcome: z.enum(["succeeded", "failed"]) }), async (d, actor) => {
  const bookingId = await payments.simulateTestPayment(actor, d.reference, d.outcome);
  return { to: `/bookings/${bookingId}?payment=return` };
});

/* ---------- Messages, reviews, safety, support ---------- */

export const startConversation = action("conversation", z.object({ userId: id }), async (d, actor) => ({ to: `/messages/${await messaging.openConversation(actor, d.userId)}` }), { limit: [20, HOUR] });
export const sendMessage = action("message", z.object({ conversationId: id, body: maybe(4000), file: upload.optional() }).refine((d) => d.body || d.file, { path: ["body"], params: { key: "required" } }), async (d, actor) => {
  const m = await messaging.sendMessage(actor, d.conversationId, d.body ?? "", d.file);
  refresh();
  return m.flagged ? { message: "messageNoted" } : undefined;
}, { limit: [30, MIN] });
export const appealModeration = action("appeal", z.object({ id, text: text(10, 1000) }), async (d, actor) => {
  await moderation.appealModeration(actor, d.id, d.text);
  refresh();
  return { message: "appealSent" };
}, { limit: [10, HOUR] });
export const blockUser = action("block", z.object({ userId: id }), async (d, actor) => {
  await blocks.blockUser(actor, d.userId);
  refresh();
  return { message: "blocked" };
});
export const unblockUser = action("unblock", z.object({ userId: id }), async (d, actor) => {
  await blocks.unblockUser(actor, d.userId);
  refresh();
  return { message: "unblocked" };
});
export const report = action("report", z.object({ targetType: z.enum(["user", "message", "review"]), targetId: id, reason: z.enum(REPORT_REASONS), details: maybe(1000) }), async (d, actor) => {
  await trust.createReport(actor, d);
  return { message: "reportSent" };
}, { limit: [10, HOUR] });
export const leaveReview = action("review", z.object({ bookingId: id, rating: z.coerce.number().int().min(1).max(5), comment: text(10, 1500) }), async (d, actor) => {
  await trust.leaveReview(actor, d);
  refresh();
  return { message: "reviewSent" };
});
export const contact = action("contact", z.object({ name: text(2, 80), email, topic: z.enum(["account", "booking", "payment", "safety", "privacy", "other"]), message: text(10, 3000), source: z.enum(["contact", "assistant"]).default("contact") }), async (d, actor) => {
  await trust.createTicket({ ...d, userId: actor?.id });
  refresh();
  return { message: "ticketSent" };
}, { public: true, limit: [5, HOUR] });

/* ---------- Assistants ---------- */

const question = text(3, 500);
export const askDiscovery = action("ai-discovery", z.object({ question }), async (d, actor) => ({ data: await discoveryAssistant(actor, d.question) }), { public: true, limit: [15, 10 * MIN] });
export const askOnboarding = action("ai-onboarding", z.object({}), async (_, actor) => ({ data: await onboardingAssistant(actor) }), { limit: [15, 10 * MIN] });
export const askBooking = action("ai-booking", z.object({ mentorId: id, question, timezone: text(1, 60) }), async (d, actor) => ({ data: await bookingAssistant(actor, d.mentorId, d.question, d.timezone) }), { public: true, limit: [20, 10 * MIN] });
export const askSupport = action("ai-support", z.object({ question }), async (d, actor) => ({ data: await supportAssistant(actor, d.question, await getLocale()) }), { public: true, limit: [15, 10 * MIN] });

/* ---------- Administration. Every service called here checks the administrator role itself ---------- */

const reason = text(3, 1000);
export const adminSetStatus = action("admin", z.object({ id, status: z.enum(["active", "restricted", "suspended"]), reason }), async (d, actor) => {
  await admin.setUserStatus(actor, d.id, d.status, d.reason);
  refresh();
  return { message: "saved" };
});
export const adminApplication = action("admin", z.object({ id, decision: z.enum(["approve", "reject"]), note: maybe(1000) }), async (d, actor) => {
  await admin.decideApplication(actor, d.id, d.decision === "approve", d.note);
  refresh();
  return { message: "decisionSaved" };
});
export const adminVerification = action("admin", z.object({ id, decision: z.enum(["approve", "reject"]), note: maybe(1000) }), async (d, actor) => {
  await admin.decideVerification(actor, d.id, d.decision === "approve", d.note);
  refresh();
  return { message: "decisionSaved" };
});
export const adminReport = action("admin", z.object({ id, decision: z.enum(["resolved", "dismissed"]), resolution: reason, hideReview: flag }), async (d, actor) => {
  await admin.resolveReport(actor, d.id, d.decision, d.resolution, d.hideReview);
  refresh();
  return { message: "decisionSaved" };
});
export const adminDispute = action("admin", z.object({ id, decision: z.enum(["refund", "release"]), resolution: text(10, 1000) }), async (d, actor) => {
  await bookings.resolveDispute(actor, d.id, d.decision, d.resolution);
  refresh();
  return { message: "decisionSaved" };
});
export const adminPayout = action("admin", z.object({ id, status: z.enum(["processing", "paid", "failed"]), reference: maybe(120), note: maybe(500), confirmed: flag })
  .refine((d) => d.status !== "paid" || d.reference, { path: ["reference"], params: { key: "payoutReference" } })
  .refine((d) => d.status !== "paid" || d.confirmed, { path: ["confirmed"], params: { key: "payoutConfirmed" } }).refine((d) => d.status !== "failed" || d.note, { path: ["note"], params: { key: "required" } }), async (d, actor) => {
  await payments.updatePayout(actor, d.id, d.status, { reference: d.reference, note: d.note, confirmed: d.confirmed });
  refresh();
  return { message: "saved" };
});
export const adminPayoutDetails = action("admin", z.object({ mentorId: id }), async (d, actor) => ({ data: await payments.revealPayoutDetails(actor, d.mentorId) }));
export const adminRetryRefund = action("admin", z.object({ bookingId: id }), async (d, actor) => {
  await payments.retryRefund(actor, d.bookingId);
  refresh();
  return { message: "saved" };
});
export const adminRefund = action("admin", z.object({ bookingId: id, reason: text(10, 200) }), async (d, actor) => {
  await payments.adminRefund(actor, d.bookingId, d.reason);
  refresh();
  return { message: "refundStarted" };
});
export const adminCommission = action("admin-commission", z.object({ percent: z.coerce.number().min(0).max(commission.MAX_BPS / 100), reason, password: text(1, 128) }), async (d, actor) => {
  await checkPassword(d.password);
  await commission.setCommission(actor, Math.round(d.percent * 100), d.reason);
  refresh();
  return { message: "commissionSaved" };
}, { limit: [8, HOUR] });
export const adminModeration = action("admin", z.object({ id, decision: z.enum(["confirm", "overturn"]), note: maybe(1000) }), async (d, actor) => {
  await moderation.decideModeration(actor, d.id, d.decision, d.note);
  refresh();
  return { message: "decisionSaved" };
});
export const adminCategory = action("admin", z.object({
  id: id.optional(), nameEn: text(2, 60), nameFr: text(2, 60), descriptionEn: text(5, 200), descriptionFr: text(5, 200), keywords: list(60, 40), sortOrder: z.coerce.number().int().min(0).max(999).default(0), active: flag,
}), async (d, actor) => {
  await admin.saveCategory(actor, { id: d.id, name: { en: d.nameEn, fr: d.nameFr }, description: { en: d.descriptionEn, fr: d.descriptionFr }, keywords: d.keywords, sortOrder: d.sortOrder, active: d.active });
  refresh();
  return { message: "saved" };
});
export const adminCorrection = action("admin", z.object({ id, decision: z.enum(["done", "reject"]), response: reason }), async (d, actor) => {
  await privacy.answerCorrection(actor, d.id, d.decision === "done", d.response);
  refresh();
  return { message: "decisionSaved" };
});
export const adminTicket = action("admin", z.object({ id, reply: text(5, 3000) }), async (d, actor) => {
  await admin.answerTicket(actor, d.id, d.reply);
  refresh();
  return { message: "replySent" };
});
