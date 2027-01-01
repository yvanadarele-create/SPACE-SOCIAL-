import type { MetadataRoute } from "next";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { env } from "@/lib/env";
import { LEGAL } from "@/lib/legal";

export const dynamic = "force-dynamic";
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const mp = schema.mentorProfiles;
  const mentors = await db.select({ slug: mp.slug }).from(mp).innerJoin(schema.users, eq(schema.users.id, mp.userId)).where(and(eq(mp.published, true), eq(schema.users.status, "active"))).limit(5000);
  const base = env().APP_URL.replace(/\/$/, "");
  return ["", "/mentors", "/how-it-works", "/become-a-mentor", "/about", "/contact", "/help", ...LEGAL.map((s) => `/legal/${s}`), ...mentors.map((m) => `/mentors/${m.slug}`)]
    .map((p) => ({ url: `${base}${p || "/"}`, alternates: { languages: { en: `${base}${p || "/"}`, fr: `${base}/fr${p}` } } }));
}
