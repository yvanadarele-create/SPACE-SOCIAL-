import { and, desc, eq, gt, inArray, isNull, lt, ne, or, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { assertInGoodStanding, type Actor } from "../actor";
import { AppError } from "../errors";
import { publish } from "../live";
import { notify } from "../notify";
import { isBlockedBetween } from "./blocks";
import { listed } from "./discovery";
import { deleteFile, storeUpload } from "./files";
import { guardMessage } from "./moderation";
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

/** People can send each other files once a booking between them was accepted, not before. */
export async function canAttach(a: string, other: string) {
  const b = schema.bookings;
  const [r] = await db.select({ id: b.id }).from(b).where(and(or(and(eq(b.seekerId, a), eq(b.mentorId, other)), and(eq(b.mentorId, a), eq(b.seekerId, other))), inArray(b.status, ["accepted", "awaiting_payment", "confirmed", "completed", "disputed"]))).limit(1);
  return !!r;
}
const PIECES_MINUTES = 15;

export async function sendMessage(actor: Actor, conversationId: string, body: string, file?: File) {
  assertInGoodStanding(actor);
  await assertMember(actor.id, conversationId);
  const to = await otherMember(actor.id, conversationId);
  if (!to) throw new AppError("not_found");
  if (await isBlockedBetween(actor.id, to)) throw new AppError("blocked");
  if (file && !(await canAttach(actor.id, to))) throw new AppError("attachments_closed");
  const before = await db.select({ body: m.body }).from(m).where(and(eq(m.conversationId, conversationId), eq(m.senderId, actor.id), gt(m.createdAt, new Date(Date.now() - PIECES_MINUTES * 60_000)))).orderBy(desc(m.createdAt)).limit(8);
  const noted = await guardMessage(actor, conversationId, body, before.reverse().map((x) => x.body));
  const stored = file ? await storeUpload(actor, file, "message") : null;
  const msg = await deliver(conversationId, actor.id, body, stored?.id).catch(async (e) => { if (stored) await deleteFile(stored.id); throw e; });
  const flagged = await noted(msg.id);
  await flagMessageIfUnsafe(msg.id, actor.id, body);
  return { ...msg, flagged };
}

/** Saves the message and tells the other person. Everything that can refuse a message has happened before. */
export async function deliver(conversationId: string, senderId: string, body: string, fileId?: string) {
  const to = await otherMember(senderId, conversationId);
  if (!to || (await isBlockedBetween(senderId, to))) throw new AppError("blocked");
  const now = new Date();
  const [msg] = await db.transaction(async (tx) => {
    const rows = await tx.insert(m).values({ conversationId, senderId, body, fileId, createdAt: now }).returning();
    await tx.update(c).set({ lastMessageAt: now }).where(eq(c.id, conversationId));
    await tx.update(cm).set({ lastReadAt: now, lastDeliveredAt: now }).where(and(eq(cm.conversationId, conversationId), eq(cm.userId, senderId)));
    return rows;
  });
  // One notification per unread conversation, not one per message.
  const n = schema.notifications, href = `/messages/${conversationId}`;
  const [pending] = await db.select({ id: n.id }).from(n).where(and(eq(n.userId, to), eq(n.type, "message_received"), eq(n.href, href), isNull(n.readAt))).limit(1);
  if (!pending) {
    const [p] = await db.select({ name: schema.profiles.displayName }).from(schema.profiles).where(eq(schema.profiles.userId, senderId));
    await notify(to, "message_received", { name: p?.name ?? "" }, href);
  }
  await publish([to, senderId]);
  return msg;
}

/** The person's device has asked for news, so everything sent until now has reached it. The senders see "Delivered". */
export async function markDelivered(userId: string) {
  const rows = await db.update(cm).set({ lastDeliveredAt: new Date() }).where(and(eq(cm.userId, userId),
    sql`exists (select 1 from messages x where x.conversation_id = ${cm.conversationId} and x.sender_id <> ${userId} and (${cm.lastDeliveredAt} is null or x.created_at > ${cm.lastDeliveredAt}))`)).returning({ id: cm.conversationId });
  if (!rows.length) return;
  const others = await db.select({ id: cm.userId }).from(cm).where(and(inArray(cm.conversationId, rows.map((r) => r.id)), ne(cm.userId, userId)));
  await publish(others.map((o) => o.id));
}

export async function listConversations(userId: string, limit = 50) {
  const o = sql`(select user_id from conversation_members x where x.conversation_id = ${c.id} and x.user_id <> ${userId} limit 1)`;
  return db.select({
    id: c.id, lastMessageAt: c.lastMessageAt, otherId: schema.profiles.userId, otherName: schema.profiles.displayName, otherAvatar: schema.profiles.avatarFileId,
    preview: sql<string | null>`(select left(body, 140) from messages where conversation_id = ${c.id} order by created_at desc limit 1)`,
    previewFile: sql<boolean>`coalesce((select file_id is not null from messages where conversation_id = ${c.id} order by created_at desc limit 1), false)`,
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
  const [[other], rows, [seen], attach] = await Promise.all([
    db.select({ id: schema.profiles.userId, name: schema.profiles.displayName, avatar: schema.profiles.avatarFileId, slug: schema.mentorProfiles.slug, listed: sql<boolean>`coalesce(${listed()}, false)` }).from(schema.profiles)
      .innerJoin(schema.users, eq(schema.users.id, schema.profiles.userId)).leftJoin(schema.mentorProfiles, eq(schema.mentorProfiles.userId, schema.profiles.userId)).where(eq(schema.profiles.userId, otherId!)),
    db.select({ id: m.id, senderId: m.senderId, body: m.body, createdAt: m.createdAt, fileId: m.fileId, fileType: schema.files.mimeType }).from(m).leftJoin(schema.files, eq(schema.files.id, m.fileId)).where(and(eq(m.conversationId, id), before ? lt(m.createdAt, before) : undefined)).orderBy(desc(m.createdAt)).limit(size + 1),
    db.select({ read: cm.lastReadAt, delivered: cm.lastDeliveredAt }).from(cm).where(and(eq(cm.conversationId, id), eq(cm.userId, otherId!))),
    canAttach(actor.id, otherId!),
  ]);
  const more = rows.length > size;
  const blocked = await isBlockedBetween(actor.id, otherId!);
  return { id, other, messages: rows.slice(0, size).reverse(), more, blocked, seen, canAttach: attach };
}
export async function markConversationRead(actor: Actor, id: string) {
  await assertMember(actor.id, id);
  const now = new Date();
  const fresh = await db.update(cm).set({ lastReadAt: now, lastDeliveredAt: now }).where(and(eq(cm.conversationId, id), eq(cm.userId, actor.id),
    sql`exists (select 1 from messages x where x.conversation_id = ${cm.conversationId} and x.sender_id <> ${actor.id} and (${cm.lastReadAt} is null or x.created_at > ${cm.lastReadAt}))`)).returning({ id: cm.userId });
  const n = schema.notifications;
  const seen = await db.update(n).set({ readAt: now }).where(and(eq(n.userId, actor.id), eq(n.href, `/messages/${id}`), isNull(n.readAt))).returning({ id: n.id });
  // Only when something changed, otherwise two open pages would wake each other for ever.
  if (fresh.length || seen.length) await publish([(await otherMember(actor.id, id))!, actor.id]);
}
