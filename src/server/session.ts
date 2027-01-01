import { cache } from "react";
import { cookies, headers } from "next/headers";
import { getLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { env } from "@/lib/env";
import { isAdmin, loadActor, type Actor } from "./actor";
import { auth } from "./auth";

export const getActor = cache(async (): Promise<Actor | null> => {
  const s = await auth().api.getSession({ headers: await headers() });
  if (!s) return null;
  const actor = await loadActor(s.user.id);
  return !actor || actor.status === "suspended" || actor.status === "deleted" ? null : actor;
});
async function go(href: string): Promise<never> {
  redirect({ href, locale: await getLocale() });
  throw new Error("unreachable");
}
export async function requireActor(next?: string): Promise<Actor> {
  return (await getActor()) ?? go(`/sign-in${next ? `?next=${encodeURIComponent(next)}` : ""}`);
}
export async function requireMentor(): Promise<Actor> {
  const a = await requireActor();
  return a.roles.includes("mentor") ? a : go("/become-a-mentor");
}
/** Everyone else is sent away as if the page did not exist. */
export async function requireAdmin(): Promise<Actor | null> {
  const a = await requireActor("/admin");
  return isAdmin(a) ? a : null;
}
/** Which side of a two-role account the person is looking at. Only changes the menu, never the permissions. */
export async function currentView(actor: Actor): Promise<"seeker" | "mentor"> {
  const v = (await headers()).get("x-space-view") ?? (await cookies()).get("space_view")?.value;
  return v === "mentor" && actor.roles.includes("mentor") ? "mentor" : "seeker";
}
/** The visitor's address as seen by our own proxy. Earlier entries in the header can be forged, so they are ignored. */
export async function clientIp(): Promise<string> {
  const hops = env().TRUST_PROXY_HOPS;
  const list = ((await headers()).get("x-forwarded-for") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return hops === 0 ? "direct" : (list[list.length - hops] ?? list[0] ?? "unknown");
}
