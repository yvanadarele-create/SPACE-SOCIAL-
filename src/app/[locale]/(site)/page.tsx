import { getLocale, getTranslations } from "next-intl/server";
import { Planet } from "@/components/planet/planet";
import { MentorList, MentorRow } from "@/components/mentor-row";
import { Empty } from "@/components/ui";
import { localized } from "@/i18n/messages";
import { Link } from "@/i18n/navigation";
import { featuredMentors } from "@/server/services/discovery";
import { activeCategories } from "@/server/services/mentors";

export default async function Home() {
  const [t, locale, categories, mentors] = await Promise.all([getTranslations(), getLocale(), activeCategories(), featuredMentors(3)]);
  const steps = (p: "s" | "m") => [1, 2, 3].map((n) => ({ n, title: t(`home.${p}${n}` as "home.s1"), body: t(`home.${p}${n}b` as "home.s1b") }));
  return (
    <main id="content">
      <section className="relative -mt-[4.5rem] overflow-hidden pt-16">
        <div className="wrap grid items-center lg:min-h-[min(100svh,60rem)] lg:grid-cols-[minmax(0,33rem)_1fr]">
          <div className="h-[calc(min(76vw,30rem)+.5rem)] lg:hidden" />
          <div className="pointer-events-none relative z-10 pb-16 pt-4 lg:py-20 [&_a]:pointer-events-auto">
            <h1 className="text-[clamp(2.75rem,6.6vw,5.1rem)]">{t("home.title")}</h1>
            <p className="mt-6 max-w-[38ch] text-lg text-soft sm:text-xl">{t("home.lead")}</p>
            <div className="mt-8 flex flex-wrap gap-3"><Link href="/mentors" className="btn btn-primary px-6 text-lg">{t("nav.find")}</Link><Link href="/become-a-mentor" className="btn btn-plain px-6 text-lg">{t("nav.become")}</Link></div>
          </div>
        </div>
        <Planet hint={t("home.planetHint")} pause={t("home.planetPause")} play={t("home.planetPlay")} className="left-1/2 top-[calc(min(40vw,15.75rem)+4.5rem)] w-[min(50vw,18.75rem)] -translate-x-1/2 -translate-y-1/2 lg:left-[71%] lg:top-1/2 lg:w-[clamp(20rem,34vw,34rem)]" />
      </section>

      <section className="wrap py-20 sm:py-32">
        <h2 className="text-3xl sm:text-5xl">{t("home.categories")}</h2>
        <p className="mt-2 text-lg text-muted">{t("home.categoriesBody")}</p>
        <ul className="mt-8 grid gap-x-10 sm:grid-cols-2">
          {categories.map((c) => (
            <li key={c.id} className="group relative border-t border-line py-5 transition-colors hover:border-white/40">
              <h3 className="text-xl"><Link href={`/mentors?category=${c.slug}`} className="transition-colors after:absolute after:inset-0 group-hover:text-violet">{localized(c.name, locale)}</Link></h3>
              <p className="text-muted">{localized(c.description, locale)}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="wrap pb-20 sm:pb-32">
        {mentors.length ? (
          <>
            <div className="mb-6 flex flex-wrap items-end justify-between gap-3"><div><h2 className="text-3xl sm:text-5xl">{t("home.featured")}</h2><p className="mt-2 text-lg text-muted">{t("home.featuredBody")}</p></div><Link href="/mentors" className="btn btn-plain">{t("common.seeAll")}</Link></div>
            <MentorList>{mentors.map((m) => <MentorRow key={m.id} mentor={m} />)}</MentorList>
          </>
        ) : <Empty title={t("home.noMentors")} action={<Link href="/become-a-mentor" className="btn btn-primary">{t("nav.become")}</Link>}>{t("home.noMentorsBody")}</Empty>}
      </section>

      <section>
        <div className="wrap grid gap-16 border-t border-line py-20 sm:py-32 lg:grid-cols-2 lg:gap-20">
          {([["seekers", "s", "/mentors", "find"], ["mentors", "m", "/become-a-mentor", "become"]] as const).map(([k, p, href, cta]) => (
            <div key={k}>
              <h2 className="text-2xl sm:text-3xl">{t(`home.${k}`)}</h2>
              <ol className="mt-6">
                {steps(p).map((s) => (
                  <li key={s.n} className="relative grid grid-cols-[3rem_1fr] gap-4 pb-8 last:pb-0 not-last:before:absolute not-last:before:left-6 not-last:before:top-12 not-last:before:h-full not-last:before:border-l not-last:before:border-white/15">
                    <span className={`wide relative flex size-12 items-center justify-center rounded-full border border-white/20 bg-black text-lg font-semibold`}>{s.n}</span>
                    <div className="pt-2"><h3 className="text-lg">{s.title}</h3><p className="mt-1 max-w-[48ch] text-muted">{s.body}</p></div>
                  </li>
                ))}
              </ol>
              <Link href={href} className="btn btn-plain mt-8">{t(`nav.${cta}`)}</Link>
            </div>
          ))}
        </div>
      </section>

      <section className="wrap grid gap-12 border-t border-line py-20 sm:py-32 lg:grid-cols-[1fr_1.6fr]">
        <div><h2 className="text-3xl sm:text-5xl">{t("home.trust")}</h2><p className="mt-3 max-w-[40ch] text-lg text-muted">{t("home.trustBody")}</p><p className="mt-5"><Link href="/legal/guidelines" className="link font-medium">{t("home.guidelines")}</Link></p></div>
        <dl className="grid gap-x-10 gap-y-8 sm:grid-cols-2">
          {([1, 2, 3, 4] as const).map((n) => <div key={n}><dt className="wide text-lg font-semibold">{t(`home.t${n}`)}</dt><dd className="mt-1.5 text-muted">{t(`home.t${n}b`)}</dd></div>)}
        </dl>
      </section>

      <section className="horizon">
        <div className="wrap flex flex-col items-center pb-[clamp(16rem,30vw,26rem)] pt-16 text-center">
          <h2 className="max-w-[18ch] text-4xl sm:text-6xl">{t("home.final")}</h2><p className="mt-5 max-w-[46ch] text-lg text-muted">{t("home.finalBody")}</p>
          <Link href="/sign-up" className="btn btn-primary mt-8 px-7 text-lg">{t("nav.signUp")}</Link>
        </div>
      </section>
    </main>
  );
}
