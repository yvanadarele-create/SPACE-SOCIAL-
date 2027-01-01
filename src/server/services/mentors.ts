import { deleteFile } from "./files";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { db, schema, type Executor } from "@/db";
import { env } from "@/lib/env";
import { fold, slugify } from "@/lib/text";
import { clockToMinutes } from "@/lib/time";
import { assertInGoodStanding, assertRole, type Actor } from "../actor";
import { audit } from "../audit";
import { encrypt } from "../crypto";
import { AppError } from "../errors";
import { isMeetingUrl } from "../adapters/meeting";
import { notifyAdmins } from "../notify";
import { guardText } from "./moderation";

const mp = schema.mentorProfiles;

export const REQUIRED_STEPS = ["headline", "bio", "category", "skills", "languages", "experience", "price", "availability"] as const;
export const OPTIONAL_STEPS = ["photo", "meeting"] as const;
export type Step = (typeof REQUIRED_STEPS)[number] | (typeof OPTIONAL_STEPS)[number];

/** Adds the mentor role to an existing account: nobody needs a second account. */
export async function becomeMentor(actor: Actor) {
  assertInGoodStanding(actor);
  await db.transaction(async (tx) => {
    await tx.insert(schema.userRoles).values({ userId: actor.id, role: "mentor" }).onConflictDoNothing();
    const base = slugify(actor.displayName) || "mentor";
    const taken = await tx.select({ id: mp.userId }).from(mp).where(eq(mp.slug, base));
    const slug = taken.length ? `${base}-${actor.id.slice(0, 6)}` : base;
    await tx.insert(mp).values({ userId: actor.id, slug, languages: [actor.locale] }).onConflictDoNothing();
  });
  await audit("role.mentor_added", { actorId: actor.id, targetType: "user", targetId: actor.id });
}

export async function getMentorWorkspace(userId: string) {
  const [profile] = await db.select().from(mp).where(eq(mp.userId, userId));
  if (!profile) return null;
  const [categories, skills, records, portfolio, windows, daysOff, requests, [person]] = await Promise.all([
    db.select({ id: schema.mentorCategories.categoryId }).from(schema.mentorCategories).where(eq(schema.mentorCategories.mentorId, userId)),
    db.select({ id: schema.skills.id, name: schema.skills.name, slug: schema.skills.slug }).from(schema.mentorSkills)
      .innerJoin(schema.skills, eq(schema.skills.id, schema.mentorSkills.skillId)).where(eq(schema.mentorSkills.mentorId, userId)).orderBy(asc(schema.skills.name)),
    db.select().from(schema.experienceRecords).where(eq(schema.experienceRecords.mentorId, userId)).orderBy(desc(schema.experienceRecords.startYear), desc(schema.experienceRecords.createdAt)),
    db.select().from(schema.portfolioItems).where(eq(schema.portfolioItems.mentorId, userId)).orderBy(desc(schema.portfolioItems.createdAt)),
    db.select().from(schema.availability).where(eq(schema.availability.mentorId, userId)).orderBy(asc(schema.availability.weekday), asc(schema.availability.startMinute)),
    db.select().from(schema.availabilityExceptions).where(eq(schema.availabilityExceptions.mentorId, userId)).orderBy(asc(schema.availabilityExceptions.day)),
    db.select().from(schema.verificationRequests).where(eq(schema.verificationRequests.mentorId, userId)).orderBy(desc(schema.verificationRequests.createdAt)),
    db.select({ avatar: schema.profiles.avatarFileId }).from(schema.profiles).where(eq(schema.profiles.userId, userId)),
  ]);
  const missing = ([
    ["headline", profile.headline.length >= 10], ["bio", profile.bio.length >= 80], ["category", categories.length > 0], ["skills", skills.length > 0],
    ["languages", profile.languages.length > 0], ["experience", records.length > 0], ["price", profile.priceMinor !== null], ["availability", windows.length > 0],
    ["photo", !!person?.avatar], ["meeting", !!profile.meetingUrl || env().MEETING_PROVIDER !== "manual"],
  ] as [Step, boolean][]).filter(([, ok]) => !ok).map(([s]) => s);
  const total = REQUIRED_STEPS.length + OPTIONAL_STEPS.length;
  return {
    profile, categoryIds: categories.map((c) => c.id), skills, records, portfolio, windows, daysOff: daysOff.map((d) => d.day), requests,
    missing, canPublish: !missing.some((m) => (REQUIRED_STEPS as readonly string[]).includes(m)),
    completion: Math.round(((total - missing.length) / total) * 100),
  };
}
export type Workspace = NonNullable<Awaited<ReturnType<typeof getMentorWorkspace>>>;

/** One folded text per mentor, so that search ignores accents and works in both languages. */
async function refreshSearchText(tx: Executor, userId: string) {
  const [p] = await tx.select({ h: mp.headline, b: mp.bio, n: schema.profiles.displayName }).from(mp)
    .innerJoin(schema.profiles, eq(schema.profiles.userId, mp.userId)).where(eq(mp.userId, userId));
  if (!p) return;
  const skills = await tx.select({ n: schema.skills.name }).from(schema.mentorSkills).innerJoin(schema.skills, eq(schema.skills.id, schema.mentorSkills.skillId)).where(eq(schema.mentorSkills.mentorId, userId));
  const cats = await tx.select({ n: schema.expertiseCategories.name, k: schema.expertiseCategories.keywords }).from(schema.mentorCategories)
    .innerJoin(schema.expertiseCategories, eq(schema.expertiseCategories.id, schema.mentorCategories.categoryId)).where(eq(schema.mentorCategories.mentorId, userId));
  const recs = await tx.select({ t: schema.experienceRecords.title, o: schema.experienceRecords.organization }).from(schema.experienceRecords).where(eq(schema.experienceRecords.mentorId, userId));
  const text = [p.n, p.h, ...skills.map((s) => s.n), ...cats.flatMap((c) => Object.values(c.n)), ...recs.flatMap((r) => [r.t, r.o ?? ""]), p.b].join(" ");
  await tx.update(mp).set({ searchText: fold(text).slice(0, 8000) }).where(eq(mp.userId, userId));
}

export type MentorProfileInput = {
  headline: string; bio: string; categoryIds: string[]; skills: string[]; languages: string[]; yearsExperience?: number;
  priceMinor: number; currency: string; sessionMinutes: number; meetingUrl?: string; minNoticeHours: number;
};

export async function saveMentorProfile(actor: Actor, input: MentorProfileInput) {
  assertRole(actor, "mentor");
  if (input.meetingUrl && !isMeetingUrl(input.meetingUrl)) throw new AppError("meeting_host");
  await guardText(actor, "profile", [input.headline, input.bio, input.skills.join(", ")]);
  await db.transaction(async (tx) => {
    const valid = input.categoryIds.length
      ? await tx.select({ id: schema.expertiseCategories.id }).from(schema.expertiseCategories).where(and(inArray(schema.expertiseCategories.id, input.categoryIds), eq(schema.expertiseCategories.active, true)))
      : [];
    await tx.update(mp).set({
      headline: input.headline, bio: input.bio, languages: input.languages, yearsExperience: input.yearsExperience ?? null,
      priceMinor: input.priceMinor, currency: input.currency, sessionMinutes: input.sessionMinutes,
      meetingUrl: input.meetingUrl ?? null, minNoticeHours: input.minNoticeHours,
    }).where(eq(mp.userId, actor.id));
    await tx.delete(schema.mentorCategories).where(eq(schema.mentorCategories.mentorId, actor.id));
    if (valid.length) await tx.insert(schema.mentorCategories).values(valid.map((c) => ({ mentorId: actor.id, categoryId: c.id })));
    const bySlug = new Map(input.skills.map((s) => [slugify(s), s.trim()] as const).filter(([s]) => s));
    await tx.delete(schema.mentorSkills).where(eq(schema.mentorSkills.mentorId, actor.id));
    if (bySlug.size) {
      await tx.insert(schema.skills).values([...bySlug].map(([slug, name]) => ({ slug, name }))).onConflictDoNothing();
      const rows = await tx.select({ id: schema.skills.id }).from(schema.skills).where(inArray(schema.skills.slug, [...bySlug.keys()]));
      await tx.insert(schema.mentorSkills).values(rows.map((r) => ({ mentorId: actor.id, skillId: r.id })));
    }
    await refreshSearchText(tx, actor.id);
  });
  await unpublishIfIncomplete(actor.id);
}

/** A listed profile always meets the publishing rules, even after later edits. */
async function unpublishIfIncomplete(userId: string) {
  const w = await getMentorWorkspace(userId);
  if (w?.profile.published && !w.canPublish) await db.update(mp).set({ published: false }).where(eq(mp.userId, userId));
}

export async function addExperience(actor: Actor, input: {
  kind: "experience" | "qualification" | "achievement"; title: string; organization?: string; description?: string; startYear?: number; endYear?: number;
}) {
  assertRole(actor, "mentor");
  if (input.startYear && input.endYear && input.endYear < input.startYear) throw new AppError("invalid_input");
  await guardText(actor, "profile", [input.title, input.organization, input.description]);
  await db.insert(schema.experienceRecords).values({ mentorId: actor.id, ...input });
  await refreshSearchText(db, actor.id);
}
export async function removeExperience(actor: Actor, id: string) {
  assertRole(actor, "mentor");
  const mine = and(eq(schema.experienceRecords.id, id), eq(schema.experienceRecords.mentorId, actor.id));
  // The evidence belongs to the item: it goes too, so its approval can no longer support the verified mark.
  const files = await db.transaction(async (tx) => {
    const [record] = await tx.select({ id: schema.experienceRecords.id }).from(schema.experienceRecords).where(mine).for("update");
    if (!record) throw new AppError("not_found");
    const removed = await tx.delete(schema.verificationRequests).where(eq(schema.verificationRequests.experienceId, id)).returning({ fileId: schema.verificationRequests.fileId });
    await tx.delete(schema.experienceRecords).where(mine);
    return removed;
  });
  for (const f of files) if (f.fileId) await deleteFile(f.fileId);
  await refreshSearchText(db, actor.id);
  await refreshVerified(db, actor.id);
  await unpublishIfIncomplete(actor.id);
}
export async function addPortfolio(actor: Actor, input: { title: string; description?: string; url?: string }) {
  assertRole(actor, "mentor");
  await guardText(actor, "profile", [input.title, input.description, input.url]);
  await db.insert(schema.portfolioItems).values({ mentorId: actor.id, ...input });
}
export async function removePortfolio(actor: Actor, id: string) {
  assertRole(actor, "mentor");
  const gone = await db.delete(schema.portfolioItems).where(and(eq(schema.portfolioItems.id, id), eq(schema.portfolioItems.mentorId, actor.id))).returning({ id: schema.portfolioItems.id });
  if (!gone.length) throw new AppError("not_found");
}

export async function setAvailability(actor: Actor, windows: { weekday: number; start: string; end: string }[]) {
  assertRole(actor, "mentor");
  const rows = windows.map((w) => ({ mentorId: actor.id, weekday: w.weekday, startMinute: clockToMinutes(w.start), endMinute: w.end === "00:00" ? 1440 : clockToMinutes(w.end) }));
  for (const r of rows) {
    if (r.startMinute >= r.endMinute) throw new AppError("invalid_input");
    if (rows.some((o) => o !== r && o.weekday === r.weekday && o.startMinute < r.endMinute && o.endMinute > r.startMinute)) throw new AppError("invalid_input");
  }
  await db.transaction(async (tx) => {
    await tx.delete(schema.availability).where(eq(schema.availability.mentorId, actor.id));
    if (rows.length) await tx.insert(schema.availability).values(rows);
  });
  await unpublishIfIncomplete(actor.id);
}
export async function addDayOff(actor: Actor, day: string) {
  assertRole(actor, "mentor");
  await db.insert(schema.availabilityExceptions).values({ mentorId: actor.id, day }).onConflictDoNothing();
}
export async function removeDayOff(actor: Actor, day: string) {
  assertRole(actor, "mentor");
  await db.delete(schema.availabilityExceptions).where(and(eq(schema.availabilityExceptions.mentorId, actor.id), eq(schema.availabilityExceptions.day, day)));
}

/** The first publication may need one review. After approval the mentor publishes, edits and hides freely. */
export async function publishProfile(actor: Actor) {
  assertRole(actor, "mentor");
  assertInGoodStanding(actor);
  const w = await getMentorWorkspace(actor.id);
  if (!w) throw new AppError("not_found");
  if (!w.canPublish) throw new AppError("profile_incomplete", { missing: w.missing });
  const approved = w.profile.applicationStatus === "approved" || env().MENTOR_REVIEW_REQUIRED === "false";
  if (approved) {
    await db.update(mp).set({ published: true, applicationStatus: "approved", approvedAt: w.profile.approvedAt ?? new Date() }).where(eq(mp.userId, actor.id));
    await audit("mentor.published", { actorId: actor.id, targetType: "mentor", targetId: actor.id });
    return "published" as const;
  }
  if (w.profile.applicationStatus === "submitted") throw new AppError("already_pending");
  await db.update(mp).set({ applicationStatus: "submitted", submittedAt: new Date(), applicationNote: null }).where(eq(mp.userId, actor.id));
  await audit("mentor.submitted", { actorId: actor.id, targetType: "mentor", targetId: actor.id });
  await notifyAdmins(actor.displayName, "/admin/applications");
  return "submitted" as const;
}
export async function unpublishProfile(actor: Actor) {
  assertRole(actor, "mentor");
  await db.update(mp).set({ published: false }).where(eq(mp.userId, actor.id));
}

export async function submitEvidence(actor: Actor, input: { claim: string; experienceId?: string; fileId?: string; evidenceUrl?: string }) {
  assertRole(actor, "mentor");
  if (!input.fileId && !input.evidenceUrl) throw new AppError("invalid_input");
  if (input.experienceId) {
    const [r] = await db.select({ id: schema.experienceRecords.id }).from(schema.experienceRecords).where(and(eq(schema.experienceRecords.id, input.experienceId), eq(schema.experienceRecords.mentorId, actor.id)));
    if (!r) throw new AppError("not_found");
  }
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.verificationRequests).where(and(eq(schema.verificationRequests.mentorId, actor.id), eq(schema.verificationRequests.status, "pending")));
  if (n >= 10) throw new AppError("too_many_requests_open");
  await db.insert(schema.verificationRequests).values({ mentorId: actor.id, ...input });
  await audit("verification.submitted", { actorId: actor.id, targetType: "mentor", targetId: actor.id });
  await notifyAdmins(actor.displayName, "/admin/verification");
}

/** The badge follows from approved evidence and disappears with it. */
export async function refreshVerified(tx: Executor, mentorId: string) {
  const [r] = await tx.select({ id: schema.verificationRequests.id }).from(schema.verificationRequests).where(and(
    eq(schema.verificationRequests.mentorId, mentorId), eq(schema.verificationRequests.status, "approved"),
    sql`(${schema.verificationRequests.experienceId} is null or exists (select 1 from ${schema.experienceRecords} where ${schema.experienceRecords.id} = ${schema.verificationRequests.experienceId}))`,
  )).limit(1);
  await tx.update(mp).set({ verifiedAt: r ? sql`coalesce(${mp.verifiedAt}, now())` : null }).where(eq(mp.userId, mentorId));
}

export async function savePayoutDetails(actor: Actor, input: { method: string; details: string }) {
  assertRole(actor, "mentor");
  await db.update(mp).set({ payoutMethod: input.method, payoutDetailsEnc: encrypt(input.details) }).where(eq(mp.userId, actor.id));
  await audit("payout.details_changed", { actorId: actor.id, targetType: "user", targetId: actor.id });
}

export const activeCategories = () =>
  db.select().from(schema.expertiseCategories).where(eq(schema.expertiseCategories.active, true)).orderBy(asc(schema.expertiseCategories.sortOrder), asc(schema.expertiseCategories.slug));

export async function renameForSearch(userId: string) {
  await refreshSearchText(db, userId);
}
