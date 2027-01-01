import { getTranslations } from "next-intl/server";
import { BookingList } from "@/components/booking-list";
import { ConversationList } from "@/components/conversations";
import { MentorList, MentorRow } from "@/components/mentor-row";
import { PageTitle, Quiet, Section } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { getPreferences } from "@/server/services/account";
import { listBookings } from "@/server/services/bookings";
import { mentorCards, recommendForSeeker, savedMentorIds } from "@/server/services/discovery";
import { listConversations } from "@/server/services/messaging";
import { requireActor } from "@/server/session";

export default async function SeekerOverview() {
  const actor = await requireActor();
  const [t, prefs, rec, upcoming, pending, chats, savedIds] = await Promise.all([getTranslations(), getPreferences(actor.id), recommendForSeeker(actor), listBookings(actor, "seeker", "upcoming", 5), listBookings(actor, "seeker", "requests", 5), listConversations(actor.id, 3), savedMentorIds(actor.id)]);
  const saved = await mentorCards(savedIds.slice(0, 3));
  const all = (href: string) => <Link href={href} className="link">{t("common.seeAll")}</Link>;
  return (
    <>
      <PageTitle title={t("dash.hello", { name: actor.displayName })}><Link href="/mentors" className="btn btn-primary">{t("nav.find")}</Link></PageTitle>
      <Section title={t("seeker.upcoming")} aside={upcoming.length ? all("/seeker/bookings") : null} sheet={false}>{upcoming.length ? <BookingList rows={upcoming} as="seeker" tz={actor.timezone} /> : <Quiet>{t("seeker.noUpcoming")}</Quiet>}</Section>
      <Section title={t("seeker.pending")} sheet={false}>{pending.length ? <BookingList rows={pending} as="seeker" tz={actor.timezone} /> : <Quiet>{t("seeker.noPending")}</Quiet>}</Section>
      <Section title={t("seeker.recommended")} aside={prefs ? <Link href="/settings#preferences" className="link">{t("seeker.setPreferences")}</Link> : null} sheet={false}>
        {rec.length ? <MentorList>{rec.map((r) => <MentorRow key={r.mentor.id} mentor={r.mentor} reasons={r.reasons} />)}</MentorList>
          : <div className="sheet p-5"><p>{t(prefs ? "seeker.noneFit" : "seeker.recommendedEmpty")}</p><Link href={prefs ? "/mentors" : "/onboarding"} className="btn btn-plain mt-3">{t(prefs ? "seeker.browse" : "seeker.setPreferences")}</Link></div>}
      </Section>
      <Section title={t("seeker.recent")} aside={chats.length ? all("/messages") : null} sheet={false}>{chats.length ? <ConversationList rows={chats} tz={actor.timezone} /> : <Quiet>{t("seeker.noRecent")}</Quiet>}</Section>
      {saved.length > 0 && <Section title={t("seeker.saved")} aside={all("/seeker/saved")} sheet={false}><MentorList>{saved.map((m) => <MentorRow key={m.id} mentor={m} />)}</MentorList></Section>}
    </>
  );
}
