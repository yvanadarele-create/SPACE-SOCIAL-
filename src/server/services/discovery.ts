import { and, arrayOverlaps, asc, count, desc, eq, exists, gte, inArray, isNotNull, like, lte, or, sql, type SQL } from "drizzle-orm";
import { db, schema } from "@/db";
import { slugify, terms } from "@/lib/text";
import { freeSlots } from "@/lib/time";
import type { Actor } from "../actor";

const mp = schema.mentorProfiles, pr = schema.profiles, u = schema.users;

/** The single definition of "publicly visible mentor". Every public query goes through it. */
export const listed = () => and(eq(mp.published, true), eq(mp.applicationStatus, "approved"), eq(u.status, "active"))!;

const card = {
  id: mp.userId, slug: mp.slug, name: pr.displayName, headline: mp.headline, languages: mp.languages, years: mp.yearsExperience,
  priceMinor: mp.priceMinor, currency: mp.currency, sessionMinutes: mp.sessionMinutes, verified: sql<boolean>`${mp.verifiedAt} is not null`,
  rating100: mp.ratingAvg100, ratingCount: mp.ratingCount, sessionsCompleted: mp.sessionsCompleted, avatarFileId: pr.avatarFileId,
};
const base = () => db.select(card).from(mp).innerJoin(pr, eq(pr.userId, mp.userId)).innerJoin(u, eq(u.id, mp.userId)).$dynamic();

export type MentorCard = Awaited<ReturnType<typeof base>>[number] & { categoryIds: string[]; skills: string[] };

async function decorate(rows: Awaited<ReturnType<typeof base>>): Promise<MentorCard[]> {
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const [cats, skills] = await Promise.all([
    db.select().from(schema.mentorCategories).where(inArray(schema.mentorCategories.mentorId, ids)),
    db.select({ m: schema.mentorSkills.mentorId, n: schema.skills.name }).from(schema.mentorSkills).innerJoin(schema.skills, eq(schema.skills.id, schema.mentorSkills.skillId)).where(inArray(schema.mentorSkills.mentorId, ids)).orderBy(asc(schema.skills.name)),
  ]);
  return rows.map((r) => ({ ...r, categoryIds: cats.filter((c) => c.mentorId === r.id).map((c) => c.categoryId), skills: skills.filter((s) => s.m === r.id).map((s) => s.n) }));
}

export type SearchInput = {
  q?: string; category?: string; skill?: string; language?: string; currency?: string; maxPriceMinor?: number; minYears?: number;
  verified?: boolean; minRating?: number; weekday?: number; sort?: "relevance" | "price" | "rating" | "newest"; page?: number;
};
export const PAGE_SIZE = 12;

const matchesAny = (words: string[]) => words.map((w) => like(mp.searchText, `%${w}%`));
const hits = (words: string[]) => sql<number>`(${sql.join(words.map((w) => sql`(case when ${mp.searchText} like ${`%${w}%`} then 1 else 0 end)`), sql` + `)})`;

export async function searchMentors(input: SearchInput) {
  const words = terms(input.q ?? "");
  const where: (SQL | undefined)[] = [listed()];
  if (words.length) where.push(or(...matchesAny(words)));
  if (input.category) {
    where.push(exists(db.select({ x: sql`1` }).from(schema.mentorCategories).innerJoin(schema.expertiseCategories, eq(schema.expertiseCategories.id, schema.mentorCategories.categoryId))
      .where(and(eq(schema.mentorCategories.mentorId, mp.userId), eq(schema.expertiseCategories.slug, input.category)))));
  }
  if (input.skill) {
    where.push(exists(db.select({ x: sql`1` }).from(schema.mentorSkills).innerJoin(schema.skills, eq(schema.skills.id, schema.mentorSkills.skillId))
      .where(and(eq(schema.mentorSkills.mentorId, mp.userId), like(schema.skills.slug, `%${slugify(input.skill)}%`)))));
  }
  if (input.weekday) {
    where.push(exists(db.select({ x: sql`1` }).from(schema.availability).where(and(eq(schema.availability.mentorId, mp.userId), eq(schema.availability.weekday, input.weekday)))));
  }
  if (input.language) where.push(arrayOverlaps(mp.languages, [input.language]));
  if (input.currency) where.push(eq(mp.currency, input.currency));
  // A price only means something in one currency, so the limit applies with the currency filter.
  if (input.currency && input.maxPriceMinor !== undefined) where.push(lte(mp.priceMinor, input.maxPriceMinor));
  if (input.minYears) where.push(gte(mp.yearsExperience, input.minYears));
  if (input.verified) where.push(isNotNull(mp.verifiedAt));
  if (input.minRating) where.push(and(gte(mp.ratingAvg100, input.minRating * 100), gte(mp.ratingCount, 1)));

  const order: SQL[] =
    input.sort === "price" ? [asc(mp.currency), asc(mp.priceMinor)]
    : input.sort === "rating" ? [desc(mp.ratingAvg100), desc(mp.ratingCount)]
    : input.sort === "newest" ? [sql`${mp.approvedAt} desc nulls last`]
    : [...(words.length ? [desc(hits(words))] : []), sql`${mp.verifiedAt} is null`, desc(mp.ratingAvg100), desc(mp.ratingCount)];
  const page = Math.max(1, input.page ?? 1);
  const cond = and(...where);
  const [rows, [{ total }]] = await Promise.all([
    base().where(cond).orderBy(...order, asc(mp.userId)).limit(PAGE_SIZE).offset((page - 1) * PAGE_SIZE),
    db.select({ total: count() }).from(mp).innerJoin(u, eq(u.id, mp.userId)).where(cond),
  ]);
  return { mentors: await decorate(rows), total, page, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)) };
}

export type Reason = "category" | "keywords" | "language" | "budget" | "availability" | "verified" | "rating";
export type Recommendation = { mentor: MentorCard; score: number; reasons: Reason[] };
export type MatchCriteria = { categoryIds?: string[]; words?: string[]; languages?: string[]; budgetMinor?: number | null; currency?: string | null; weekday?: number; excludeId?: string };

/** The whole ranking rule. Seekers are shown the reasons, so nothing about the order is hidden. */
export const WEIGHTS: Record<Reason, number> = { category: 40, keywords: 30, language: 15, budget: 15, availability: 10, verified: 5, rating: 5 };

export async function recommendMentors(c: MatchCriteria, limit = 6): Promise<Recommendation[]> {
  const words = c.words ?? [];
  const wanted: SQL[] = [...matchesAny(words)];
  if (c.categoryIds?.length) wanted.push(inArray(mp.userId, db.select({ id: schema.mentorCategories.mentorId }).from(schema.mentorCategories).where(inArray(schema.mentorCategories.categoryId, c.categoryIds))));
  if (!wanted.length && !c.languages?.length && !c.budgetMinor) return [];
  const rows = await decorate(await base().where(and(listed(), wanted.length ? or(...wanted) : undefined)).orderBy(desc(mp.ratingAvg100), asc(mp.userId)).limit(300));
  const ids = rows.map((r) => r.id);
  if (!ids.length) return [];
  const days = await db.select({ m: schema.availability.mentorId, d: schema.availability.weekday }).from(schema.availability).where(inArray(schema.availability.mentorId, ids));
  const texts = words.length ? await db.select({ id: mp.userId, t: mp.searchText }).from(mp).where(inArray(mp.userId, ids)) : [];
  return rows.filter((m) => m.id !== c.excludeId).map((m) => {
    const reasons: Reason[] = [];
    let score = 0;
    const add = (r: Reason, share = 1) => { reasons.push(r); score += WEIGHTS[r] * share; };
    if (c.categoryIds?.some((id) => m.categoryIds.includes(id))) add("category");
    if (words.length) {
      const text = texts.find((t) => t.id === m.id)?.t ?? "";
      const n = words.filter((w) => text.includes(w)).length;
      if (n) add("keywords", n / words.length);
    }
    if (c.languages?.some((l) => m.languages.includes(l))) add("language");
    if (c.budgetMinor && c.currency === m.currency && m.priceMinor !== null && m.priceMinor <= c.budgetMinor) add("budget");
    if (c.weekday && days.some((d) => d.m === m.id && d.d === c.weekday)) add("availability");
    if (m.verified) add("verified");
    if (m.ratingCount > 0 && m.rating100 >= 400) add("rating");
    return { mentor: m, score: Math.round(score), reasons };
  }).filter((r) => r.reasons.some((x) => x !== "verified" && x !== "rating")).sort((a, b) => b.score - a.score || a.mentor.id.localeCompare(b.mentor.id)).slice(0, limit);
}

export async function recommendForSeeker(actor: Actor, limit = 3) {
  const [p] = await db.select().from(schema.seekerPreferences).where(eq(schema.seekerPreferences.userId, actor.id));
  if (!p) return [];
  return recommendMentors({ categoryIds: p.categoryIds, words: terms(p.goal ?? ""), languages: p.languages, budgetMinor: p.budgetMinor, currency: p.currency, excludeId: actor.id }, limit);
}

export async function featuredMentors(limit = 3) {
  return decorate(await base().where(listed()).orderBy(sql`${mp.verifiedAt} is null`, desc(mp.ratingAvg100), sql`${mp.approvedAt} desc nulls last`).limit(limit));
}
export async function mentorCards(ids: string[]) {
  return ids.length ? decorate(await base().where(and(listed(), inArray(mp.userId, ids)))) : [];
}

/** What the public may see. Email, meeting link, payout details and evidence files are never selected here. */
export async function getPublicMentor(slug: string) {
  const [row] = await base().where(and(listed(), eq(mp.slug, slug)));
  if (!row) return null;
  const [mentor] = await decorate([row]);
  const [[extra], records, portfolio, categories, windows, reviews] = await Promise.all([
    db.select({ bio: mp.bio, timezone: pr.timezone, country: pr.country, minNoticeHours: mp.minNoticeHours }).from(mp).innerJoin(pr, eq(pr.userId, mp.userId)).where(eq(mp.userId, row.id)),
    db.select().from(schema.experienceRecords).where(eq(schema.experienceRecords.mentorId, row.id)).orderBy(sql`${schema.experienceRecords.startYear} desc nulls last`),
    db.select().from(schema.portfolioItems).where(eq(schema.portfolioItems.mentorId, row.id)).orderBy(desc(schema.portfolioItems.createdAt)),
    db.select({ id: schema.expertiseCategories.id, slug: schema.expertiseCategories.slug, name: schema.expertiseCategories.name }).from(schema.mentorCategories).innerJoin(schema.expertiseCategories, eq(schema.expertiseCategories.id, schema.mentorCategories.categoryId)).where(eq(schema.mentorCategories.mentorId, row.id)),
    db.select({ weekday: schema.availability.weekday, startMinute: schema.availability.startMinute, endMinute: schema.availability.endMinute }).from(schema.availability).where(eq(schema.availability.mentorId, row.id)).orderBy(asc(schema.availability.weekday), asc(schema.availability.startMinute)),
    db.select({ id: schema.reviews.id, rating: schema.reviews.rating, comment: schema.reviews.comment, createdAt: schema.reviews.createdAt, author: pr.displayName }).from(schema.reviews).innerJoin(pr, eq(pr.userId, schema.reviews.seekerId)).where(and(eq(schema.reviews.mentorId, row.id), eq(schema.reviews.hidden, false))).orderBy(desc(schema.reviews.createdAt)).limit(20),
  ]);
  return { ...mentor, ...extra, records, portfolio, categories, windows, reviews };
}
export type PublicMentor = NonNullable<Awaited<ReturnType<typeof getPublicMentor>>>;

export const LIVE = ["accepted", "awaiting_payment", "confirmed"] as const;

export async function slotsForMentor(mentorId: string, days = 28, now = new Date(), ignoreBookingId?: string) {
  const [m] = await db.select({ tz: pr.timezone, dur: mp.sessionMinutes, notice: mp.minNoticeHours }).from(mp).innerJoin(pr, eq(pr.userId, mp.userId)).where(eq(mp.userId, mentorId));
  if (!m) return [];
  const [windows, off, busy] = await Promise.all([
    db.select().from(schema.availability).where(eq(schema.availability.mentorId, mentorId)),
    db.select({ day: schema.availabilityExceptions.day }).from(schema.availabilityExceptions).where(eq(schema.availabilityExceptions.mentorId, mentorId)),
    db.select({ id: schema.bookings.id, startsAt: schema.bookings.startsAt, endsAt: schema.bookings.endsAt }).from(schema.bookings).where(and(eq(schema.bookings.mentorId, mentorId), inArray(schema.bookings.status, [...LIVE]), gte(schema.bookings.endsAt, now))),
  ]);
  return freeSlots({ windows, daysOff: off.map((o) => o.day), busy: busy.filter((b) => b.id !== ignoreBookingId), timezone: m.tz, durationMinutes: m.dur, minNoticeHours: m.notice, now, days });
}

export async function toggleSaved(actor: Actor, mentorId: string) {
  const t = schema.savedMentors;
  const gone = await db.delete(t).where(and(eq(t.userId, actor.id), eq(t.mentorId, mentorId))).returning();
  if (gone.length) return false;
  const [m] = await base().where(and(listed(), eq(mp.userId, mentorId)));
  if (m && m.id !== actor.id) await db.insert(t).values({ userId: actor.id, mentorId }).onConflictDoNothing();
  return !!m;
}
export async function savedMentorIds(userId: string) {
  return (await db.select({ id: schema.savedMentors.mentorId }).from(schema.savedMentors).where(eq(schema.savedMentors.userId, userId)).orderBy(desc(schema.savedMentors.createdAt))).map((r) => r.id);
}
