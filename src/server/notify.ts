import { and, count, desc, eq, inArray, isNull } from "drizzle-orm";
import { createTranslator } from "next-intl";
import { db, schema } from "@/db";
import { env } from "@/lib/env";
import { loadMessages, normalizeLocale } from "@/i18n/messages";
import { sendEmail } from "./adapters/email";
import { publish } from "./live";

export type NotificationType =
  | "booking_requested" | "booking_accepted" | "booking_declined" | "booking_confirmed" | "booking_cancelled" | "booking_completed"
  | "booking_reminder" | "reschedule_proposed" | "reschedule_accepted" | "reschedule_declined" | "meeting_updated"
  | "payment_failed" | "refund_succeeded" | "dispute_opened" | "dispute_resolved"
  | "message_received" | "review_received" | "application_approved" | "application_rejected"
  | "verification_approved" | "verification_rejected" | "payout_updated" | "account_status" | "privacy_updated" | "support_reply" | "moderation_updated" | "earning_refunded" | "admin_attention";

/** Creates the in-app notification, then an email in the person's own language if they allow it. Never includes message text. */
export async function notify(userId: string, type: NotificationType, params: Record<string, string> = {}, href?: string) {
  await db.insert(schema.notifications).values({ userId, type, params, href });
  await publish([userId]);
  const [r] = await db.select({ email: schema.users.email, status: schema.users.status, p: schema.profiles }).from(schema.users)
    .innerJoin(schema.profiles, eq(schema.profiles.userId, schema.users.id)).where(eq(schema.users.id, userId));
  if (!r || r.status === "deleted") return;
  const important = type === "account_status" || type === "privacy_updated";
  const wanted = type === "booking_reminder" ? r.p.reminderNotifications : r.p.emailNotifications;
  if (!wanted && !important) return;
  const locale = normalizeLocale(r.p.locale);
  const t = createTranslator({ locale, messages: loadMessages(locale) as never }) as unknown as (key: string, v?: Record<string, string>) => string;
  const line = t(`notify.${type}`, params);
  await sendEmail({
    to: r.email,
    subject: line,
    text: [t("email.hello", { name: r.p.displayName }), line, href ? t("email.open", { url: `${env().APP_URL}${locale === "en" ? "" : `/${locale}`}${href}` }) : "", t("email.footer")].filter(Boolean).join("\n\n"),
  });
}

export async function notifyAdmins(topic: string, href: string) {
  const admins = await db.select({ id: schema.userRoles.userId }).from(schema.userRoles).where(eq(schema.userRoles.role, "admin"));
  for (const a of admins) await notify(a.id, "admin_attention", { topic }, href);
}

export async function listNotifications(userId: string, limit = 50) {
  return db.select().from(schema.notifications).where(eq(schema.notifications.userId, userId)).orderBy(desc(schema.notifications.createdAt)).limit(limit);
}
export async function unreadNotifications(userId: string) {
  const [r] = await db.select({ n: count() }).from(schema.notifications).where(and(eq(schema.notifications.userId, userId), isNull(schema.notifications.readAt)));
  return r.n;
}
export async function markNotificationsRead(userId: string, ids?: string[]) {
  await db.update(schema.notifications).set({ readAt: new Date() })
    .where(and(eq(schema.notifications.userId, userId), isNull(schema.notifications.readAt), ids?.length ? inArray(schema.notifications.id, ids) : undefined));
}
