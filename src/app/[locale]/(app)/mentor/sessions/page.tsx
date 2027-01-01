import { getTranslations } from "next-intl/server";
import { BookingList } from "@/components/booking-list";
import { Empty, PageTitle, Tabs } from "@/components/ui";
import { one, type Query } from "@/lib/query";
import { listBookings } from "@/server/services/bookings";
import { requireMentor } from "@/server/session";

export default async function Sessions({ searchParams }: { searchParams: Query }) {
  const [t, actor, q] = [await getTranslations(), await requireMentor(), await searchParams];
  const view = one(q.view) === "past" ? "past" : "upcoming";
  const rows = await listBookings(actor, "mentor", view);
  return (
    <>
      <PageTitle title={t("dash.sessions")} />
      <Tabs label={t("dash.sessions")} items={(["upcoming", "past"] as const).map((v) => ({ href: `/mentor/sessions?view=${v}`, label: t(`seeker.tabs.${v}`), active: v === view }))} />
      {rows.length ? <BookingList rows={rows} as="mentor" tz={actor.timezone} /> : <Empty title={t("mentorApp.noSessions")} />}
    </>
  );
}
