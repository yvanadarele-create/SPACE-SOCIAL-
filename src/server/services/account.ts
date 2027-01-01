import { and, desc, eq } from "drizzle-orm";
import { db, schema, type Executor } from "@/db";
import { isTimezone } from "@/lib/time";
import type { Actor } from "../actor";
import { AppError } from "../errors";
import { renameForSearch } from "./mentors";
import { guardText } from "./moderation";

/** Change this date when the legal texts change. The date is stored with every agreement. */
export const POLICY_VERSION = "2027-01-01";

/** Called by the sign-in system for every new account, whichever way it was created. */
export async function provisionUser(userId: string, name: string) {
  await db.insert(schema.profiles).values({ userId, displayName: name }).onConflictDoNothing();
  await db.insert(schema.userRoles).values({ userId, role: "seeker" }).onConflictDoNothing();
}
export async function recordConsent(userId: string, kind: "terms" | "privacy" | "mentor_terms" | "ai_processing" | "product_email", granted: boolean, tx: Executor = db) {
  await tx.insert(schema.consentRecords).values({ userId, kind, granted, version: POLICY_VERSION });
}
export async function hasConsent(userId: string, kind: "ai_processing" | "product_email" | "mentor_terms") {
  const c = schema.consentRecords;
  const [r] = await db.select({ g: c.granted }).from(c).where(and(eq(c.userId, userId), eq(c.kind, kind))).orderBy(desc(c.createdAt)).limit(1);
  return r?.g ?? false;
}
export async function setupAccount(userId: string, locale: string, timezone: string) {
  await db.update(schema.profiles).set({ locale, timezone: isTimezone(timezone) ? timezone : "UTC" }).where(eq(schema.profiles.userId, userId));
  await recordConsent(userId, "terms", true);
  await recordConsent(userId, "privacy", true);
}
export async function updateProfile(actor: Actor, input: { displayName: string; country?: string; timezone: string; locale: string }) {
  if (!isTimezone(input.timezone)) throw new AppError("invalid_input");
  await guardText(actor, "profile", [input.displayName]);
  await db.update(schema.profiles).set({ ...input, country: input.country ?? null }).where(eq(schema.profiles.userId, actor.id));
  await db.update(schema.users).set({ name: input.displayName }).where(eq(schema.users.id, actor.id));
  if (actor.roles.includes("mentor")) await renameForSearch(actor.id);
}
export async function updateNotificationSettings(actor: Actor, input: { emailNotifications: boolean; reminderNotifications: boolean }) {
  await db.update(schema.profiles).set(input).where(eq(schema.profiles.userId, actor.id));
}
export async function getProfile(userId: string) {
  const [p] = await db.select().from(schema.profiles).where(eq(schema.profiles.userId, userId));
  return p;
}
export type PreferencesInput = { categoryIds: string[]; languages: string[]; goal?: string; budgetMinor?: number; currency?: string };
export async function savePreferences(actor: Actor, input: PreferencesInput) {
  const row = { categoryIds: input.categoryIds, languages: input.languages, goal: input.goal ?? null, budgetMinor: input.budgetMinor ?? null, currency: input.currency ?? null };
  await db.insert(schema.seekerPreferences).values({ userId: actor.id, ...row }).onConflictDoUpdate({ target: schema.seekerPreferences.userId, set: row });
  await db.update(schema.profiles).set({ onboardedAt: new Date() }).where(eq(schema.profiles.userId, actor.id));
}
export async function getPreferences(userId: string) {
  const [p] = await db.select().from(schema.seekerPreferences).where(eq(schema.seekerPreferences.userId, userId));
  return p ?? null;
}
