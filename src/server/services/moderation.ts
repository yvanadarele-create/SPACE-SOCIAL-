import { and, count, desc, eq, gte, isNotNull, isNull, ne, or, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { DAY } from "@/lib/time";
import { isAdmin, type Actor } from "../actor";
import { audit } from "../audit";
import { AppError } from "../errors";
import { assessContact, type Assessment } from "../moderation/contact-guard";
import { notify, notifyAdmins } from "../notify";
import { deliver } from "./messaging";

const ev = schema.moderationEvents;
export type Place = (typeof ev.$inferSelect)["place"];
/** Stopped texts are counted for this long. Nothing is decided by the count alone: it only calls an administrator. */
export const STRIKE_DAYS = 30;
export const STRIKES_FOR_REVIEW = 3;
const PAGE = 25;

/** Stopped texts of the last 30 days, without the ones an administrator found to be fine. */
export async function strikes(userId: string) {
  const [r] = await db.select({ n: count() }).from(ev).where(and(eq(ev.userId, userId), eq(ev.verdict, "blocked"), ne(ev.status, "overturned"), gte(ev.createdAt, new Date(Date.now() - STRIKE_DAYS * DAY))));
  return r.n;
}
async function record(userId: string, place: Place, a: Assessment, excerpt: string, extra: { conversationId?: string; messageId?: string } = {}) {
  const text = excerpt.slice(0, 4000);
  const [same] = await db.select({ id: ev.id }).from(ev).where(and(eq(ev.userId, userId), eq(ev.place, place), eq(ev.verdict, a.verdict as "flagged"), eq(ev.excerpt, text), extra.conversationId ? eq(ev.conversationId, extra.conversationId) : undefined, gte(ev.createdAt, new Date(Date.now() - DAY)))).limit(1);
  if (same) return; // pressing "Send" twice is one attempt
  const [row] = await db.insert(ev).values({ userId, place, verdict: a.verdict as "flagged", signals: a.signals, excerpt: text, ...extra }).returning({ id: ev.id });
  await audit(`moderation.${a.verdict}`, { actorId: userId, targetType: "moderation", targetId: row.id, metadata: { place, signals: a.signals } });
  if (a.verdict === "blocked" && (await strikes(userId)) % STRIKES_FOR_REVIEW === 0) await notifyAdmins("moderation", "/admin/moderation");
}

/** For everything that other people can read. Stops the text, or lets it through and leaves a note for an administrator. */
export async function guardText(actor: Actor, place: Exclude<Place, "message">, texts: (string | null | undefined)[]) {
  for (const text of texts) {
    if (!text) continue;
    const a = assessContact(text);
    if (a.verdict === "clear") continue;
    await record(actor.id, place, a, text);
    if (a.verdict === "blocked") throw new AppError("contact_sharing");
  }
}
export async function guardMessage(actor: Actor, conversationId: string, body: string, before: string[]): Promise<(messageId: string) => Promise<boolean>> {
  const a = assessContact(body, before);
  if (a.verdict === "blocked") {
    await record(actor.id, "message", a, body, { conversationId });
    throw new AppError("contact_sharing");
  }
  return async (messageId) => {
    if (a.verdict !== "flagged") return false;
    await record(actor.id, "message", a, body, { conversationId, messageId });
    return true;
  };
}

/* ---------- The person's own view ---------- */

export const myModeration = (actor: Actor) =>
  db.select({ id: ev.id, place: ev.place, signals: ev.signals, excerpt: ev.excerpt, status: ev.status, appeal: ev.appeal, reviewNote: ev.reviewNote, createdAt: ev.createdAt }).from(ev)
    .where(and(eq(ev.userId, actor.id), eq(ev.verdict, "blocked"))).orderBy(desc(ev.createdAt)).limit(50);

/** One appeal for each stopped text, also after an administrator has already looked at it. */
export async function appealModeration(actor: Actor, id: string, text: string) {
  const [r] = await db.update(ev).set({ appeal: text, appealedAt: new Date(), status: "open" })
    .where(and(eq(ev.id, id), eq(ev.userId, actor.id), eq(ev.verdict, "blocked"), isNull(ev.appeal), ne(ev.status, "overturned"))).returning({ id: ev.id });
  if (!r) throw new AppError("not_found");
  await audit("moderation.appealed", { actorId: actor.id, targetType: "moderation", targetId: id });
  await notifyAdmins("moderation", "/admin/moderation");
}

/* ---------- Administrators ---------- */

const VIEWS = { appeals: and(eq(ev.status, "open"), isNotNull(ev.appeal)), stopped: and(eq(ev.status, "open"), eq(ev.verdict, "blocked"), isNull(ev.appeal)), flagged: and(eq(ev.status, "open"), eq(ev.verdict, "flagged")), done: ne(ev.status, "open") };
export type ModerationView = keyof typeof VIEWS;
/** What waits for a decision: every appeal, and everybody who was stopped several times. */
export async function moderationQueue() {
  const [r] = await db.select({ n: sql<number>`count(*) filter (where ${ev.appeal} is not null)::int` }).from(ev).where(eq(ev.status, "open"));
  const again = await db.select({ u: ev.userId }).from(ev).where(and(eq(ev.status, "open"), eq(ev.verdict, "blocked"), isNull(ev.appeal), gte(ev.createdAt, new Date(Date.now() - STRIKE_DAYS * DAY)))).groupBy(ev.userId).having(sql`count(*) >= ${STRIKES_FOR_REVIEW}`);
  return r.n + again.length;
}
export async function listModeration(admin: Actor, view: ModerationView, page = 1) {
  if (!isAdmin(admin)) throw new AppError("forbidden");
  const recent = sql<number>`(select count(*)::int from moderation_events x where x.user_id = ${ev.userId} and x.verdict = 'blocked' and x.status <> 'overturned' and x.created_at > now() - make_interval(days => ${STRIKE_DAYS}))`;
  const where = VIEWS[view];
  const rows = await db.select({ e: ev, name: schema.profiles.displayName, recent }).from(ev).innerJoin(schema.profiles, eq(schema.profiles.userId, ev.userId)).where(where)
    .orderBy(...(view === "done" ? [desc(ev.reviewedAt)] : view === "appeals" ? [ev.appealedAt] : [desc(recent), desc(ev.createdAt)])).limit(PAGE).offset((Math.max(1, page) - 1) * PAGE);
  const [{ n }] = await db.select({ n: count() }).from(ev).where(where);
  return { rows, pages: Math.max(1, Math.ceil(n / PAGE)), total: n };
}
/** "overturn" means it was fine: the count goes down, and a stopped message is delivered now. */
export async function decideModeration(admin: Actor, id: string, decision: "confirm" | "overturn", note?: string) {
  if (!isAdmin(admin)) throw new AppError("forbidden");
  const row = await db.transaction(async (tx) => {
    const [cur] = await tx.select().from(ev).where(and(eq(ev.id, id), eq(ev.status, "open"))).for("update");
    if (!cur) throw new AppError("not_found");
    if (cur.userId === admin.id) throw new AppError("forbidden");
    if (cur.appeal && decision === "confirm" && !note?.trim()) throw new AppError("reason_required");
    await tx.update(ev).set({ status: decision === "confirm" ? "confirmed" : "overturned", reviewNote: note ?? null, reviewedBy: admin.id, reviewedAt: new Date() }).where(eq(ev.id, id));
    await tx.insert(schema.adminActions).values({ adminId: admin.id, action: `moderation.${decision}`, targetType: "user", targetId: cur.userId, reason: note });
    return cur;
  });
  await audit(`admin.moderation.${decision}`, { actorId: admin.id, targetType: "moderation", targetId: id });
  if (decision === "overturn" && row.verdict === "blocked" && row.place === "message" && row.conversationId) {
    const sent = await deliver(row.conversationId, row.userId, row.excerpt).catch((e) => { if (e instanceof AppError) return null; throw e; });
    if (sent) await db.update(ev).set({ messageId: sent.id }).where(eq(ev.id, id));
  }
  if (row.verdict === "blocked" && (row.appeal || decision === "overturn")) await notify(row.userId, "moderation_updated", {}, "/messages/protection");
}
export const moderationOf = async (admin: Actor, userId: string) => {
  if (!isAdmin(admin)) throw new AppError("forbidden");
  return db.select().from(ev).where(and(eq(ev.userId, userId), or(eq(ev.verdict, "blocked"), eq(ev.status, "confirmed")))).orderBy(desc(ev.createdAt)).limit(10);
};
