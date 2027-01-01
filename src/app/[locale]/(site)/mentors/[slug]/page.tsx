import { Bookmark, BookmarkCheck } from "lucide-react";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { cache } from "react";
import { startConversation, toggleSaved } from "@/app/actions";
import { BookingForm } from "@/components/booking-form";
import { ActionForm, Submit } from "@/components/form";
import { Price } from "@/components/mentor-row";
import { BlockButton, ReportButton } from "@/components/safety";
import { Avatar, Badge, Rating, Verified } from "@/components/ui";
import { localized } from "@/i18n/messages";
import { Link } from "@/i18n/navigation";
import { formatDate, languageName, weekdayName } from "@/lib/format";
import { minutesToClock } from "@/lib/time";
import { getPublicMentor, savedMentorIds, slotsForMentor } from "@/server/services/discovery";
import { getActor } from "@/server/session";

const load = cache(getPublicMentor);
type Props = { params: Promise<{ slug: string }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const m = await load((await params).slug);
  return m ? { title: m.name, description: m.headline } : {};
}

export default async function MentorPage({ params }: Props) {
  const { slug } = await params;
  const [m, t, locale, actor] = await Promise.all([load(slug), getTranslations(), getLocale(), getActor()]);
  if (!m) notFound();
  const own = actor?.id === m.id;
  const [slots, saved] = await Promise.all([slotsForMentor(m.id), actor ? savedMentorIds(actor.id) : ([] as string[])]);
  const isSaved = saved.includes(m.id);
  const block = "mt-10 border-t border-line pt-8";
  return (
    <main id="content" className="wrap py-10 sm:py-14">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:gap-7">
        <Avatar name={m.name} fileId={m.avatarFileId} size={112} alt={t("common.photoOf", { name: m.name })} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1"><h1 className="text-3xl sm:text-5xl">{m.name}</h1>{m.verified && <Verified label={t("mentor.verified")} title={t("mentor.verifiedHelp")} />}</div>
          <p className="mt-2 max-w-[50ch] text-xl">{m.headline}</p>
          <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-muted">
            <li>{m.ratingCount ? <Rating value={m.rating100 / 100} label={t("mentor.stars", { n: m.rating100 / 100 })} text={t("mentor.reviewCount", { n: m.ratingCount })} /> : t("mentor.noReviews")}</li>
            {m.years !== null && <li>{t("mentor.years", { n: m.years })}</li>}
            {m.sessionsCompleted > 0 && <li>{t("mentor.sessions", { n: m.sessionsCompleted })}</li>}
            {m.country && <li>{t("mentor.based", { country: m.country })}</li>}
          </ul>
          {own ? <p className="mt-5 flex flex-wrap items-center gap-3">{t("mentor.own")} <Link href="/mentor/profile" className="btn btn-plain btn-small">{t("mentor.edit")}</Link></p> : (
            <div className="mt-5 flex flex-wrap gap-2">
              <a href="#book" className="btn btn-primary lg:hidden">{t("mentor.book")}</a>
              {actor ? <ActionForm action={startConversation} hidden={{ userId: m.id }} className=""><Submit className="btn btn-plain">{t("mentor.message")}</Submit></ActionForm>
                : <Link href={`/sign-in?next=/mentors/${m.slug}`} className="btn btn-plain">{t("mentor.message")}</Link>}
              {actor && <ActionForm action={toggleSaved} hidden={{ mentorId: m.id }} className=""><Submit className="btn btn-plain" label={t(isSaved ? "mentor.unsaveFor" : "mentor.saveFor", { name: m.name })}>{isSaved ? <BookmarkCheck aria-hidden className="size-4.5" /> : <Bookmark aria-hidden className="size-4.5" />}{t(isSaved ? "mentor.saved" : "mentor.save")}</Submit></ActionForm>}
            </div>
          )}
        </div>
      </div>

      <div className="mt-10 grid items-start gap-10 lg:grid-cols-[1fr_25rem] lg:gap-14">
        <div className="min-w-0">
          <section><h2 className="text-2xl">{t("mentor.about")}</h2><p className="mt-3 max-w-[70ch] whitespace-pre-line text-lg">{m.bio}</p></section>
          <section className={`${block} grid gap-8 sm:grid-cols-2`}>
            <div><h2 className="text-xl">{t("mentor.expertise")}</h2><ul className="mt-3 flex flex-wrap gap-2">{m.categories.map((c) => <li key={c.id}><Link href={`/mentors?category=${c.slug}`}><Badge tone="purple">{localized(c.name, locale)}</Badge></Link></li>)}</ul></div>
            <div><h2 className="text-xl">{t("mentor.languages")}</h2><p className="mt-3">{m.languages.map((l) => languageName(l, locale)).join(", ")}</p></div>
            <div className="sm:col-span-2"><h2 className="text-xl">{t("mentor.skills")}</h2><p className="mt-3">{m.skills.join(", ")}</p></div>
          </section>
          {(["experience", "qualification", "achievement"] as const).map((k) => {
            const rows = m.records.filter((r) => r.kind === k);
            return rows.length > 0 && (
              <section key={k} className={block}>
                <h2 className="text-2xl">{t(`mentor.${k}`)}</h2>
                <ul className="mt-4 space-y-5">{rows.map((r) => (
                  <li key={r.id}>
                    <div className="flex flex-wrap items-center gap-x-3"><h3 className="text-lg">{r.title}</h3>{r.verifiedAt && <Verified label={t("mentor.itemVerified")} />}</div>
                    <p className="text-muted">{[r.organization, r.startYear ? `${r.startYear} – ${r.endYear ?? t("mentor.present")}` : r.endYear].filter(Boolean).join(", ")}</p>
                    {r.description && <p className="mt-1 max-w-[65ch] whitespace-pre-line">{r.description}</p>}
                  </li>))}
                </ul>
              </section>
            );
          })}
          {m.records.some((r) => !r.verifiedAt) && <p className="mt-4 text-sm text-muted">{t("mentor.selfDeclared")}</p>}
          {m.portfolio.length > 0 && (
            <section className={block}><h2 className="text-2xl">{t("mentor.portfolio")}</h2>
              <ul className="mt-4 space-y-5">{m.portfolio.map((p) => <li key={p.id}><h3 className="text-lg">{p.title}</h3>{p.description && <p className="mt-1 max-w-[65ch] whitespace-pre-line">{p.description}</p>}{p.url && <a href={p.url} target="_blank" rel="noopener noreferrer nofollow ugc" className="link">{t("mentor.visit")}</a>}</li>)}</ul>
            </section>
          )}
          <section className={block}>
            <h2 className="text-2xl">{t("mentor.reviews")}</h2>
            {m.reviews.length ? (
              <ul className="mt-4 space-y-6">{m.reviews.map((r) => (
                <li key={r.id}>
                  <div className="flex flex-wrap items-center gap-x-3"><Rating value={r.rating} label={t("mentor.stars", { n: r.rating })} /><span className="font-semibold">{r.author}</span><span className="text-sm text-muted">{formatDate(r.createdAt, locale)}</span>{actor && <ReportButton targetType="review" targetId={r.id} name={r.author} />}</div>
                  <p className="mt-1 max-w-[65ch] whitespace-pre-line">{r.comment}</p>
                </li>))}
              </ul>
            ) : <p className="mt-3 text-muted">{t("mentor.noReviews")}</p>}
          </section>
          {actor && !own && <div className="mt-10 flex gap-1 border-t border-line pt-4"><ReportButton targetType="user" targetId={m.id} name={m.name} /><BlockButton userId={m.id} name={m.name} /></div>}
        </div>

        <aside id="book" className="sheet scroll-mt-24 p-5 sm:p-6 lg:sticky lg:top-20">
          <h2 className="text-2xl">{t("booking.formTitle")}</h2>
          <p className="mb-5 mt-1"><Price mentor={m} /></p>
          {own ? <p className="text-muted">{t("mentor.own")}</p> : actor ? <BookingForm mentorId={m.id} slots={slots.map((s) => s.toISOString())} tz={actor.timezone} />
            : <><p className="text-muted">{slots.length ? t("booking.requestNote") : t("booking.noTimes")}</p><Link href={`/sign-in?next=/mentors/${m.slug}`} className="btn btn-primary mt-4 w-full">{t("booking.signInFirst")}</Link></>}
          <div className="mt-6 border-t border-line pt-5">
            <h3 className="text-base">{t("mentor.hours")}</h3>
            <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-5 gap-y-1">{[...new Set(m.windows.map((w) => w.weekday))].map((d) => (
              <div key={d} className="contents"><dt className="first-letter:uppercase">{weekdayName(d, locale)}</dt><dd className="text-muted">{m.windows.filter((w) => w.weekday === d).map((w) => `${minutesToClock(w.startMinute)}–${minutesToClock(w.endMinute % 1440)}`).join(", ")}</dd></div>))}
            </dl>
            <p className="mt-2 text-sm text-muted">{t("mentor.hoursNote", { name: m.name, tz: (m.timezone ?? "UTC").replaceAll("_", " ") })}</p>
          </div>
        </aside>
      </div>
    </main>
  );
}
