import type { MetadataRoute } from "next";
import { env } from "@/lib/env";

export const dynamic = "force-dynamic";
export default function robots(): MetadataRoute.Robots {
  // Only the real site may appear in search engines.
  if (env().APP_ENV !== "production") return { rules: { userAgent: "*", disallow: "/" } };
  return { rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/admin", "/seeker", "/mentor/", "/messages", "/bookings", "/settings", "/fr/admin", "/fr/seeker", "/fr/mentor/", "/fr/messages", "/fr/bookings", "/fr/settings"] }, sitemap: `${env().APP_URL}/sitemap.xml` };
}
