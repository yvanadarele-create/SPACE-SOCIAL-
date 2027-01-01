import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Query } from "@/lib/query";

export async function generateMetadata(): Promise<Metadata> { return { title: (await getTranslations("auth"))("verifiedTitle") }; }

export default async function Verified({ searchParams }: { searchParams: Query }) {
  const [t, q] = [await getTranslations("auth"), await searchParams];
  return <><h1 className="text-4xl">{t(q.error ? "badLink" : "verifiedTitle")}</h1><p className="mt-3 text-muted">{t(q.error ? "badLinkBody" : "verifiedBody")}</p><Link href="/dashboard" className="btn btn-primary mt-6">{t("continue")}</Link></>;
}
