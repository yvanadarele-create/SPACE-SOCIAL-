import { and, desc, eq, or } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Actor } from "../actor";
import { AppError } from "../errors";

const b = schema.blocks;
export async function isBlockedBetween(x: string, y: string) {
  const r = await db.select({ a: b.blockerId }).from(b).where(or(and(eq(b.blockerId, x), eq(b.blockedId, y)), and(eq(b.blockerId, y), eq(b.blockedId, x)))).limit(1);
  return r.length > 0;
}
export async function blockUser(actor: Actor, userId: string) {
  if (userId === actor.id) throw new AppError("invalid_input");
  const [u] = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.id, userId));
  if (!u) throw new AppError("not_found");
  await db.insert(b).values({ blockerId: actor.id, blockedId: userId }).onConflictDoNothing();
}
export const unblockUser = (actor: Actor, userId: string) => db.delete(b).where(and(eq(b.blockerId, actor.id), eq(b.blockedId, userId)));
export const listBlocked = (userId: string) =>
  db.select({ id: b.blockedId, name: schema.profiles.displayName }).from(b).innerJoin(schema.profiles, eq(schema.profiles.userId, b.blockedId)).where(eq(b.blockerId, userId)).orderBy(desc(b.createdAt));
