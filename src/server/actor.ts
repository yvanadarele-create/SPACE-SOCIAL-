import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { env } from "@/lib/env";
import { AppError } from "./errors";

export type Role = "seeker" | "mentor" | "admin";
export type Actor = {
  id: string; email: string; emailVerified: boolean;
  status: (typeof schema.userStatus.enumValues)[number];
  roles: Role[]; displayName: string; locale: string; timezone: string; avatarFileId: string | null; onboarded: boolean;
};

/** Roles and status are read from the database on every request, never from the cookie. */
export async function loadActor(userId: string): Promise<Actor | null> {
  const [u] = await db.select({ u: schema.users, p: schema.profiles }).from(schema.users)
    .leftJoin(schema.profiles, eq(schema.profiles.userId, schema.users.id)).where(eq(schema.users.id, userId));
  if (!u) return null;
  const roles = await db.select({ role: schema.userRoles.role }).from(schema.userRoles).where(eq(schema.userRoles.userId, userId));
  return {
    id: u.u.id, email: u.u.email, emailVerified: u.u.emailVerified, status: u.u.status, roles: roles.map((r) => r.role),
    displayName: u.p?.displayName ?? u.u.name, locale: u.p?.locale ?? "en", timezone: u.p?.timezone ?? "UTC",
    avatarFileId: u.p?.avatarFileId ?? null, onboarded: !!u.p?.onboardedAt,
  };
}

export function assertRole(actor: Actor, role: Role) {
  if (actor.status === "suspended" || actor.status === "deleted") throw new AppError("account_suspended");
  if (!actor.roles.includes(role)) throw new AppError("forbidden");
}
/** For anything that reaches another person: messages, bookings, publishing, reviews. */
export function assertInGoodStanding(actor: Actor) {
  if (actor.status === "suspended" || actor.status === "deleted") throw new AppError("account_suspended");
  if (actor.status !== "active") throw new AppError("account_restricted");
  if (!actor.emailVerified && env().EMAIL_PROVIDER !== "log") throw new AppError("email_unverified");
}
export const isAdmin = (a: Actor | null | undefined) => !!a && a.status === "active" && a.roles.includes("admin");
