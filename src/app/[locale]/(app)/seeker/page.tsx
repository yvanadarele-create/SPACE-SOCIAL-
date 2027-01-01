import { getTranslations } from "next-intl/server";
import { BookingList } from "@/components/booking-list";
import { ConversationList } from "@/components/conversations";
import { NextSession } from "@/components/next-session";
import { MentorList, MentorRow } from "@/components/mentor-row";
import { PageTitle, Quiet, Section } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { getPreferences } from "@/server/services/account";
import { listBookings, sessionsToReview } from "@/server/services/bookings";
import { mentorCards, recommendForSeeker, savedMentorIds } from "@/server/services/discovery";
import { listConversations } from "@/server/services/messaging";
import { requireActor } from "@/server/session";

export default async function SeekerOverview() {
  const actor = await requireActor();
  const [t, prefs, rec, upcoming, pending, chats, savedIds, toReview] = await Promise.all([getTranslations(), getPreferences(actor.id), recommendForSeeker(actor), listBookings(actor, "seeker", "upcoming", 5), listBookings(actor, "seeker", "requests", 5), listConversations(actor.id, 3), savedMentorIds(actor.id), sessionsToReview(actor, 2)]);
  const [next, ...later] = upcoming;
  const saved = await mentorCards(savedIds.slice(0, 3));
  const all = (href: string) => <Link href={href} className="link">{t("common.seeAll")}</Link>;
  return (
    <>
      <PageTitle title={t("dash.hello", { name: actor.displayName })}><Link href="/mentors" className="btn btn-primary">{t("nav.find")}</Link></PageTitle>
      {next ? <NextSession row={next} tz={actor.timezone} /> : <Section sheet={false}><Quiet>{t("seeker.noUpcoming")}</Quiet></Section>}
      {later.length > 0 && <Section title={t("seeker.upcoming")} aside={all("/seeker/bookings")} sheet={false}><BookingList rows={later} as="seeker" tz={actor.timezone} /></Section>}
      {pending.length > 0 && <Section title={t("seeker.pending")} aside={all("/seeker/bookings?view=requests")} sheet={false}><BookingList rows={pending} as="seeker" tz={actor.timezone} /></Section>}
      {toReview.length > 0 && <Section title={t("seeker.toReview")} sheet={false}><BookingList rows={toReview} as="seeker" tz={actor.timezone} /></Section>}
      {chats.length > 0 && <Section title={t("seeker.recent")} aside={all("/messages")} sheet={false}><ConversationList rows={chats} tz={actor.timezone} /></Section>}
      <Section title={t("seeker.recommended")} aside={prefs ? <Link href="/settings#preferences" className="link">{t("seeker.setPreferences")}</Link> : null} sheet={false}>
        {rec.length ? <MentorList>{rec.map((r) => <MentorRow key={r.mentor.id} mentor={r.mentor} reasons={r.reasons} />)}</MentorList>
          : <div className="sheet p-5"><p>{t(prefs ? "seeker.noneFit" : "seeker.recommendedEmpty")}</p><Link href={prefs ? "/mentors" : "/onboarding"} className="btn btn-plain mt-3">{t(prefs ? "seeker.browse" : "seeker.setPreferences")}</Link></div>}
      </Section>
      {saved.length > 0 && <Section title={t("seeker.saved")} aside={all("/seeker/saved")} sheet={false}><MentorList>{saved.map((m) => <MentorRow key={m.id} mentor={m} />)}</MentorList></Section>}
    </>
  );
}
