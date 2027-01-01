import { getLocale, getTranslations } from "next-intl/server";
import { BookingList } from "@/components/booking-list";
import { ConversationList } from "@/components/conversations";
import { PublishPanel } from "@/components/publish-panel";
import { RequestActions } from "@/components/request-actions";
import { ReviewList } from "@/components/review-list";
import { PageTitle, Quiet, Section } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { env } from "@/lib/env";
import { formatMoney } from "@/lib/money";
import { listBookings } from "@/server/services/bookings";
import { getMentorWorkspace } from "@/server/services/mentors";
import { listConversations } from "@/server/services/messaging";
import { mentorBalances } from "@/server/services/payments";
import { reviewsFor } from "@/server/services/trust";
import { requireMentor } from "@/server/session";

export default async function MentorOverview() {
  const actor = await requireMentor();
  const [t, locale, w, requests, upcoming, chats, balances, reviews] = await Promise.all([getTranslations(), getLocale(), getMentorWorkspace(actor.id), listBookings(actor, "mentor", "requests", 5), listBookings(actor, "mentor", "upcoming", 5), listConversations(actor.id, 3), mentorBalances(actor.id), reviewsFor(actor.id)]);
  const all = (href: string) => <Link href={href} className="link">{t("common.seeAll")}</Link>;
  return (
    <>
      <PageTitle title={t("dash.hello", { name: actor.displayName })}>{w && !w.profile.published && <Link href="/mentor/profile" className="btn btn-plain">{t("mentorApp.continueProfile")}</Link>}</PageTitle>
      {w && <PublishPanel w={w} needsReview={env().MENTOR_REVIEW_REQUIRED !== "false"} />}
      <Section title={t("mentorApp.requests")} aside={requests.length ? all("/mentor/requests") : null} sheet={false}>{requests.length ? <BookingList rows={requests} as="mentor" tz={actor.timezone} actions={(r) => r.b.status === "requested" && <RequestActions id={r.b.id} size="btn-small" />} /> : <Quiet>{t("mentorApp.noRequestsBody")}</Quiet>}</Section>
      <Section title={t("mentorApp.upcoming")} aside={upcoming.length ? all("/mentor/sessions") : null} sheet={false}>{upcoming.length ? <BookingList rows={upcoming} as="mentor" tz={actor.timezone} /> : <Quiet>{t("mentorApp.noUpcoming")}</Quiet>}</Section>
      <Section title={t("mentorApp.earnings")} aside={balances.length ? all("/mentor/earnings") : null} sheet={false}>
        {balances.length ? <dl className="sheet divide-y divide-line">{balances.map((b) => <div key={b.currency} className="flex flex-wrap gap-x-12 gap-y-3 p-5"><div><dt className="text-sm text-muted">{t("mentorApp.available")}</dt><dd className="text-xl font-semibold">{formatMoney(b.available, b.currency, locale)}</dd></div><div><dt className="text-sm text-muted">{t("mentorApp.onHold", { days: 7 })}</dt><dd className="text-xl font-semibold">{formatMoney(b.onHold, b.currency, locale)}</dd></div></div>)}</dl> : <Quiet>{t("mentorApp.noEarnings")}</Quiet>}
      </Section>
      <Section title={t("seeker.recent")} aside={chats.length ? all("/messages") : null} sheet={false}>{chats.length ? <ConversationList rows={chats} tz={actor.timezone} /> : <Quiet>{t("seeker.noRecent")}</Quiet>}</Section>
      <Section title={t("mentorApp.reviews")} aside={reviews.length ? all("/mentor/reviews") : null} sheet={false}>{reviews.length ? <ReviewList rows={reviews.slice(0, 3)} /> : <Quiet>{t("mentorApp.noReviewsBody")}</Quiet>}</Section>
    </>
  );
}
