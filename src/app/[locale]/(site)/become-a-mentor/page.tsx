import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { becomeMentor } from "@/app/actions";
import { ActionForm, Check, Submit } from "@/components/form";
import { PublicPage } from "@/components/site";
import { Link } from "@/i18n/navigation";
import { formatMoney, platformFee } from "@/lib/money";
import { currentCommissionBps } from "@/server/services/commission";
import { HOLD_DAYS } from "@/server/services/earnings";
import { getActor } from "@/server/session";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("become");
  return { title: t("title"), description: t("lead") };
}
export default async function Become() {
  const [t, locale, actor] = await Promise.all([getTranslations(), getLocale(), getActor()]);
  const bps = await currentCommissionBps(), price = 20_000, fee = platformFee(price, bps);
  const money = (n: number) => formatMoney(n, "XOF", locale);
  const start = !actor ? <Link href="/sign-up?as=mentor" className="btn btn-primary px-6 text-lg">{t("become.cta")}</Link>
    : actor.roles.includes("mentor") ? <Link href="/mentor" className="btn btn-primary px-6 text-lg">{t("become.ctaMentor")}</Link>
    : (
      <ActionForm action={becomeMentor} className="sheet max-w-xl space-y-4 p-5">
        <Check name="mentorTerms" label={t.rich("become.terms", { terms: (c) => <Link href="/legal/mentor-terms" target="_blank" className="link">{c}</Link> })} />
        <Submit>{t("become.ctaIn")}</Submit>
      </ActionForm>
    );
  return (
    <PublicPage title={t("become.title")} lead={t("become.lead")}>
      {start}
      <div className="mt-16 grid gap-12 lg:grid-cols-[1fr_1.2fr] lg:gap-20">
        <div className="space-y-12">
          <section><h2 className="text-2xl">{t("become.who")}</h2><p className="mt-3 max-w-[60ch]">{t("become.whoBody")}</p></section>
          <section><h2 className="text-2xl">{t("become.money")}</h2><p className="mt-3 max-w-[60ch]">{t("become.moneyBody", { fee: bps / 100, days: HOLD_DAYS })}</p><p className="mt-3 border-l-2 border-violet pl-4">{t("become.example", { price: money(price), fee: money(fee), net: money(price - fee) })}</p></section>
        </div>
        <section><h2 className="text-2xl">{t("become.steps")}</h2><ol className="mt-4">{([1, 2, 3] as const).map((n) => <li key={n} className="border-t border-line py-5"><h3 className="text-lg">{n}. {t(`become.b${n}`)}</h3><p className="mt-1 max-w-[55ch] text-muted">{t(`become.b${n}b`)}</p></li>)}</ol></section>
      </div>
    </PublicPage>
  );
}
