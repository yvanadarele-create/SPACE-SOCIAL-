import { getTranslations } from "next-intl/server";
import { BookingList } from "@/components/booking-list";
import { ConversationList } from "@/components/conversations";
import { MoneySummary } from "@/components/money-summary";
import { PublishPanel } from "@/components/publish-panel";
import { RequestActions } from "@/components/request-actions";
import { ReviewList } from "@/components/review-list";
import { PageTitle, Quiet, Section } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { env } from "@/lib/env";
import { listBookings } from "@/server/services/bookings";
import { mentorBalances, mentorSessionCounts } from "@/server/services/earnings";
import { getMentorWorkspace } from "@/server/services/mentors";
import { listConversations } from "@/server/services/messaging";
import { reviewsFor } from "@/server/services/trust";
import { requireMentor } from "@/server/session";

export default async function MentorOverview() {
  const actor = await requireMentor();
  const [t, w, requests, upcoming, chats, balances, counts, reviews] = await Promise.all([getTranslations(), getMentorWorkspace(actor.id), listBookings(actor, "mentor", "requests", 5), listBookings(actor, "mentor", "upcoming", 5), listConversations(actor.id, 3), mentorBalances(actor.id), mentorSessionCounts(actor.id), reviewsFor(actor.id)]);
  const all = (href: string) => <Link href={href} className="link">{t("common.seeAll")}</Link>;
  return (
    <>
      <PageTitle title={t("dash.hello", { name: actor.displayName })}>{w && !w.profile.published && <Link href="/mentor/profile" className="btn btn-plain">{t("mentorApp.continueProfile")}</Link>}</PageTitle>
      {w && !w.profile.published && <PublishPanel w={w} needsReview={env().MENTOR_REVIEW_REQUIRED !== "false"} />}
      {requests.length > 0 && <Section title={t("mentorApp.requests")} aside={all("/mentor/requests")} sheet={false}><BookingList rows={requests} as="mentor" tz={actor.timezone} actions={(r) => r.b.status === "requested" && <RequestActions id={r.b.id} size="btn-small" />} /></Section>}
      <Section title={t("mentorApp.earnings")} aside={all("/mentor/earnings")} sheet={false}><MoneySummary balances={balances} currency={w?.profile.currency ?? "XOF"} counts={counts} /></Section>
      <Section title={t("mentorApp.upcoming")} aside={upcoming.length ? all("/mentor/sessions") : null} sheet={false}>{upcoming.length ? <BookingList rows={upcoming} as="mentor" tz={actor.timezone} /> : <Quiet>{t("mentorApp.noUpcoming")}</Quiet>}</Section>
      {chats.length > 0 && <Section title={t("seeker.recent")} aside={all("/messages")} sheet={false}><ConversationList rows={chats} tz={actor.timezone} /></Section>}
      {reviews.length > 0 && <Section title={t("mentorApp.reviews")} aside={all("/mentor/reviews")} sheet={false}><ReviewList rows={reviews.slice(0, 3)} /></Section>}
      {w?.profile.published && <Section title={t("mentorApp.yourProfile")} sheet={false}><PublishPanel w={w} needsReview={env().MENTOR_REVIEW_REQUIRED !== "false"} /></Section>}
    </>
  );
}
