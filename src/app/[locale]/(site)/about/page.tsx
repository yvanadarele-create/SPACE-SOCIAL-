import type { Metadata } from "next";
import { useTranslations } from "next-intl";
import { getTranslations } from "next-intl/server";
import { PublicPage } from "@/components/site";
import { Link } from "@/i18n/navigation";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations();
  return { title: t("nav.about"), description: t("about.title") };
}
export default function About() {
  const t = useTranslations();
  return (
    <PublicPage title={t("about.title")}>
      <div className="max-w-[62ch] space-y-5 text-lg"><p>{t("about.p1")}</p><p>{t("about.p2")}</p></div>
      <h2 className="mt-14 text-2xl sm:text-3xl">{t("about.believe")}</h2>
      <dl className="mt-6 grid gap-8 md:grid-cols-3">{([1, 2, 3] as const).map((n) => <div key={n} className="border-t-2 border-violet pt-4"><dt className="wide text-lg font-semibold">{t(`about.v${n}`)}</dt><dd className="mt-2 text-muted">{t(`about.v${n}b`)}</dd></div>)}</dl>
      <div className="mt-12 flex flex-wrap gap-3"><Link href="/mentors" className="btn btn-primary">{t("nav.find")}</Link><Link href="/contact" className="btn btn-plain">{t("nav.contact")}</Link></div>
    </PublicPage>
  );
}
