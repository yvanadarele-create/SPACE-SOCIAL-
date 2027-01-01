import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { Shell } from "@/components/shell";
import { Link } from "@/i18n/navigation";
import { unreadNotifications } from "@/server/notify";
import { overview } from "@/server/services/admin";
import { requireAdmin } from "@/server/session";

export const metadata: Metadata = { robots: { index: false } };
export default async function AdminLayout({ children }: { children: ReactNode }) {
  const actor = (await requireAdmin()) ?? notFound();
  const [t, n, { queues }] = await Promise.all([getTranslations(), unreadNotifications(actor.id), overview(actor)]);
  const KEYS = ["applications", "verification", "moderation", "reports", "disputes", "users", "bookings", "transactions", "commission", "categories", "privacy", "support", "audit"] as const;
  const items = [{ href: "/admin", label: t("admin.overview"), exact: true }, ...KEYS.map((k) => ({ href: `/admin/${k}`, label: t(`admin.${k}`), count: (queues as Record<string, number>)[k] }))];
  return <Shell title={t("admin.title")} items={items} unread={n} extra={<Link href="/dashboard" className="flex items-center rounded-2xl px-3 py-2.5 font-medium text-soft hover:bg-white/10 hover:text-white">{t("nav.dashboard")}</Link>}>{children}</Shell>;
}
