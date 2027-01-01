import { getTranslations } from "next-intl/server";
import { BookingList } from "@/components/booking-list";
import { Empty, PageTitle, Tabs } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { one, type Query } from "@/lib/query";
import { listBookings } from "@/server/services/bookings";
import { requireActor } from "@/server/session";

const VIEWS = ["upcoming", "requests", "past"] as const;
export default async function Bookings({ searchParams }: { searchParams: Query }) {
  const [t, actor, q] = [await getTranslations(), await requireActor(), await searchParams];
  const view = VIEWS.find((v) => v === one(q.view)) ?? "upcoming";
  const rows = await listBookings(actor, "seeker", view);
  return (
    <>
      <PageTitle title={t("dash.bookings")} />
      <Tabs label={t("dash.bookings")} items={VIEWS.map((v) => ({ href: `/seeker/bookings?view=${v}`, label: t(`seeker.tabs.${v}`), active: v === view }))} />
      {rows.length ? <BookingList rows={rows} as="seeker" tz={actor.timezone} /> : <Empty title={t("seeker.bookingsEmpty")} action={<Link href="/mentors" className="btn btn-primary">{t("nav.find")}</Link>} />}
    </>
  );
}
