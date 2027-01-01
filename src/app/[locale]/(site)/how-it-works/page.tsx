import type { Metadata } from "next";
import { useTranslations } from "next-intl";
import { getTranslations } from "next-intl/server";
import { PublicPage } from "@/components/site";
import { Link } from "@/i18n/navigation";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("how");
  return { title: t("title"), description: t("lead") };
}
export default function How() {
  const t = useTranslations();
  return (
    <PublicPage title={t("how.title")} lead={t("how.lead")}>
      <h2 className="text-2xl sm:text-3xl">{t("how.path")}</h2>
      <ol className="mt-6 grid gap-x-8 gap-y-8 md:grid-cols-4">
        {([1, 2, 3, 4] as const).map((n) => (
          <li key={n} className="border-t-4 border-purple pt-4 nth-[4]:border-emerald"><h3 className="text-xl">{n}. {t(`how.p${n}`)}</h3><p className="mt-2 text-muted">{t(`how.p${n}b`)}</p></li>
        ))}
      </ol>
      <div className="mt-16 grid gap-10 md:grid-cols-2 md:gap-16">
        <section><h2 className="text-2xl">{t("how.changes")}</h2><p className="mt-3 max-w-[60ch]">{t("how.changesBody")}</p><p className="mt-3"><Link href="/legal/booking" className="link font-medium">{t("how.policy")}</Link></p></section>
        <section><h2 className="text-2xl">{t("how.ai")}</h2><p className="mt-3 max-w-[60ch]">{t("how.aiBody")}</p><p className="mt-3"><Link href="/legal/ai" className="link font-medium">{t("how.aiPolicy")}</Link></p></section>
      </div>
      <div className="mt-14 flex flex-wrap gap-3"><Link href="/mentors" className="btn btn-primary">{t("nav.find")}</Link><Link href="/become-a-mentor" className="btn btn-plain">{t("nav.become")}</Link></div>
    </PublicPage>
  );
}
