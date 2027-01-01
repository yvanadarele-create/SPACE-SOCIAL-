import { desc, eq } from "drizzle-orm";
import { db, schema, type Executor } from "@/db";
import { env } from "@/lib/env";
import { isAdmin, type Actor } from "../actor";
import { audit } from "../audit";
import { AppError } from "../errors";

const c = schema.commissionRates;
export const MAX_BPS = 5000;

/** The rate for a booking requested now. Until an administrator sets one, the server's starting value applies. */
export async function currentCommissionBps(tx: Executor = db): Promise<number> {
  const [r] = await tx.select({ bps: c.bps }).from(c).orderBy(desc(c.createdAt), desc(c.id)).limit(1);
  return r?.bps ?? env().PLATFORM_FEE_BPS;
}
export async function setCommission(admin: Actor, bps: number, reason: string) {
  if (!isAdmin(admin)) throw new AppError("forbidden");
  if (!Number.isInteger(bps) || bps < 0 || bps > MAX_BPS) throw new AppError("invalid_input");
  if (!reason.trim()) throw new AppError("reason_required");
  const from = await currentCommissionBps();
  if (from === bps) throw new AppError("nothing_changed");
  await db.transaction(async (tx) => {
    const [row] = await tx.insert(c).values({ bps, reason, setBy: admin.id }).returning();
    await tx.insert(schema.adminActions).values({ adminId: admin.id, action: "commission.changed", targetType: "commission", targetId: row.id, reason: `${from / 100}% → ${bps / 100}%: ${reason}` });
    await audit("admin.commission.changed", { actorId: admin.id, targetType: "commission", targetId: row.id, metadata: { from, to: bps }, tx });
  });
}
export async function commissionHistory(admin: Actor) {
  if (!isAdmin(admin)) throw new AppError("forbidden");
  return db.select({ c, by: schema.profiles.displayName }).from(c).leftJoin(schema.profiles, eq(schema.profiles.userId, c.setBy)).orderBy(desc(c.createdAt)).limit(50);
}
