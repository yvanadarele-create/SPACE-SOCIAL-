import { getTranslations } from "next-intl/server";
import { BookingList } from "@/components/booking-list";
import { RequestActions } from "@/components/request-actions";
import { Empty, PageTitle } from "@/components/ui";
import { listBookings } from "@/server/services/bookings";
import { requireMentor } from "@/server/session";

export default async function Requests() {
  const [t, actor] = [await getTranslations(), await requireMentor()];
  const rows = await listBookings(actor, "mentor", "requests");
  return <><PageTitle title={t("dash.requests")} />{rows.length ? <BookingList rows={rows} as="mentor" tz={actor.timezone} actions={(r) => r.b.status === "requested" && <RequestActions id={r.b.id} size="btn-small" />} /> : <Empty title={t("mentorApp.noRequests")}>{t("mentorApp.noRequestsBody")}</Empty>}</>;
}
