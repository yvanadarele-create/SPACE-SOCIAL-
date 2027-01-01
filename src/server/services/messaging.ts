import { and, desc, eq, gt, isNull, lt, ne, or, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { assertInGoodStanding, type Actor } from "../actor";
import { AppError } from "../errors";
import { notify } from "../notify";
import { isBlockedBetween } from "./blocks";
import { listed } from "./discovery";
import { flagMessageIfUnsafe } from "./trust";

const c = schema.conversations, cm = schema.conversationMembers, m = schema.messages;
const pair = (a: string, b: string) => [a, b].sort().join(":");

/** Every read and write of a conversation goes through this check. Outsiders get "not found". */
async function assertMember(userId: string, conversationId: string) {
  const [r] = await db.select({ id: cm.userId }).from(cm).where(and(eq(cm.conversationId, conversationId), eq(cm.userId, userId)));
  if (!r) throw new AppError("not_found");
}
async function otherMember(userId: string, conversationId: string) {
  const [r] = await db.select({ id: cm.userId }).from(cm).where(and(eq(cm.conversationId, conversationId), ne(cm.userId, userId)));
  return r?.id;
}

/** A seeker can write to a listed mentor. Two people who share a booking can always write to each other. */
export async function openConversation(actor: Actor, withUserId: string): Promise<string> {
  assertInGoodStanding(actor);
  if (withUserId === actor.id) throw new AppError("own_profile");
  const key = pair(actor.id, withUserId);
  const [existing] = await db.select({ id: c.id }).from(c).where(eq(c.pairKey, key));
  if (existing) return existing.id;
  if (await isBlockedBetween(actor.id, withUserId)) throw new AppError("blocked");
  const [mentor] = await db.select({ id: schema.mentorProfiles.userId }).from(schema.mentorProfiles).innerJoin(schema.users, eq(schema.users.id, schema.mentorProfiles.userId)).where(and(eq(schema.mentorProfiles.userId, withUserId), listed()));
  if (!mentor) {
    const b = schema.bookings;
    const [shared] = await db.select({ id: b.id }).from(b).where(or(and(eq(b.seekerId, actor.id), eq(b.mentorId, withUserId)), and(eq(b.mentorId, actor.id), eq(b.seekerId, withUserId)))).limit(1);
    if (!shared) throw new AppError("mentor_unavailable");
  }
  return db.transaction(async (tx) => {
    const [made] = await tx.insert(c).values({ pairKey: key }).onConflictDoNothing().returning({ id: c.id });
    if (!made) return (await tx.select({ id: c.id }).from(c).where(eq(c.pairKey, key)))[0].id;
    await tx.insert(cm).values([{ conversationId: made.id, userId: actor.id, lastReadAt: new Date() }, { conversationId: made.id, userId: withUserId }]);
    return made.id;
  });
}

export async function sendMessage(actor: Actor, conversationId: string, body: string) {
  assertInGoodStanding(actor);
  await assertMember(actor.id, conversationId);
  const to = await otherMember(actor.id, conversationId);
  if (!to) throw new AppError("not_found");
  if (await isBlockedBetween(actor.id, to)) throw new AppError("blocked");
  const now = new Date();
  const [msg] = await db.transaction(async (tx) => {
    const rows = await tx.insert(m).values({ conversationId, senderId: actor.id, body, createdAt: now }).returning();
    await tx.update(c).set({ lastMessageAt: now }).where(eq(c.id, conversationId));
    await tx.update(cm).set({ lastReadAt: now }).where(and(eq(cm.conversationId, conversationId), eq(cm.userId, actor.id)));
    return rows;
  });
  // One notification per unread conversation, not one per message.
  const n = schema.notifications;
  const href = `/messages/${conversationId}`;
  const [pending] = await db.select({ id: n.id }).from(n).where(and(eq(n.userId, to), eq(n.type, "message_received"), eq(n.href, href), isNull(n.readAt))).limit(1);
  if (!pending) await notify(to, "message_received", { name: actor.displayName }, href);
  await flagMessageIfUnsafe(msg.id, actor.id, body);
  return msg;
}

export async function listConversations(userId: string, limit = 50) {
  const o = sql`(select user_id from conversation_members x where x.conversation_id = ${c.id} and x.user_id <> ${userId} limit 1)`;
  return db.select({
    id: c.id, lastMessageAt: c.lastMessageAt, otherId: schema.profiles.userId, otherName: schema.profiles.displayName, otherAvatar: schema.profiles.avatarFileId,
    preview: sql<string | null>`(select left(body, 140) from messages where conversation_id = ${c.id} order by created_at desc limit 1)`,
    unread: sql<number>`(select count(*)::int from messages where conversation_id = ${c.id} and sender_id <> ${userId} and (${cm.lastReadAt} is null or created_at > ${cm.lastReadAt}))`,
  }).from(cm).innerJoin(c, eq(c.id, cm.conversationId)).innerJoin(schema.profiles, sql`${schema.profiles.userId} = ${o}`)
    .where(and(eq(cm.userId, userId), sql`exists (select 1 from messages where conversation_id = ${c.id})`)).orderBy(desc(c.lastMessageAt)).limit(limit);
}
export async function unreadConversations(userId: string) {
  return (await listConversations(userId, 100)).filter((x) => x.unread > 0).length;
}

export async function getConversation(actor: Actor, id: string, before?: Date, size = 50) {
  await assertMember(actor.id, id);
  const otherId = await otherMember(actor.id, id);
  const [[other], rows] = await Promise.all([
    db.select({ id: schema.profiles.userId, name: schema.profiles.displayName, avatar: schema.profiles.avatarFileId, slug: schema.mentorProfiles.slug, listed: sql<boolean>`coalesce(${listed()}, false)` }).from(schema.profiles)
      .innerJoin(schema.users, eq(schema.users.id, schema.profiles.userId)).leftJoin(schema.mentorProfiles, eq(schema.mentorProfiles.userId, schema.profiles.userId)).where(eq(schema.profiles.userId, otherId!)),
    db.select().from(m).where(and(eq(m.conversationId, id), before ? lt(m.createdAt, before) : undefined)).orderBy(desc(m.createdAt)).limit(size + 1),
  ]);
  const more = rows.length > size;
  const blocked = await isBlockedBetween(actor.id, otherId!);
  return { id, other, messages: rows.slice(0, size).reverse(), more, blocked };
}
export async function markConversationRead(actor: Actor, id: string) {
  await assertMember(actor.id, id);
  await db.update(cm).set({ lastReadAt: new Date() }).where(and(eq(cm.conversationId, id), eq(cm.userId, actor.id)));
  const n = schema.notifications;
  await db.update(n).set({ readAt: new Date() }).where(and(eq(n.userId, actor.id), eq(n.href, `/messages/${id}`), isNull(n.readAt)));
}
/** Lets the open conversation refresh only when there is something new. */
export async function hasNewMessages(actor: Actor, id: string, since: Date) {
  await assertMember(actor.id, id);
  const [r] = await db.select({ id: m.id }).from(m).where(and(eq(m.conversationId, id), gt(m.createdAt, since))).limit(1);
  return !!r;
}
