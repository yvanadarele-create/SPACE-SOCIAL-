import { and, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Actor } from "../actor";
import { roomPass, roomsOnSite } from "../adapters/meeting";
import { audit } from "../audit";
import { AppError } from "../errors";
import { getBooking, type Booking } from "./bookings";

const EARLY = 15 * 60_000, LATE = 30 * 60_000;
/** The door opens 15 minutes before the session and closes 30 minutes after its planned end. */
export function roomTimes(b: Pick<Booking, "status" | "startsAt" | "endsAt">, now = Date.now()) {
  const opensAt = new Date(b.startsAt.getTime() - EARLY), closesAt = new Date(b.endsAt.getTime() + LATE);
  return { opensAt, closesAt, over: now >= closesAt.getTime(), open: b.status === "confirmed" && now >= opensAt.getTime() && now < closesAt.getTime() };
}
/** Only the two people of a confirmed session get a pass, and only around its time. To anyone else, administrators included, the session does not exist. */
export async function enterRoom(actor: Actor, bookingId: string) {
  if (!roomsOnSite()) throw new AppError("not_found");
  const { b } = await getBooking(actor, bookingId);
  const times = roomTimes(b);
  if (!times.open) throw new AppError("room_closed");
  const p = schema.bookingParticipants;
  const [seat] = await db.update(p).set({ lastJoinedAt: new Date(), firstJoinedAt: sql`coalesce(${p.firstJoinedAt}, now())` }).where(and(eq(p.bookingId, bookingId), eq(p.userId, actor.id))).returning();
  if (!seat) throw new AppError("not_found");
  await audit("room.entered", { actorId: actor.id, targetType: "booking", targetId: bookingId });
  return { ...roomPass(bookingId, { id: actor.id, name: actor.displayName }), closesAt: times.closesAt.toISOString() };
}
