import { getTranslations } from "next-intl/server";
import { BookingList } from "@/components/booking-list";
import { ReviewList } from "@/components/review-list";
import { Empty, PageTitle, Section } from "@/components/ui";
import { listBookings } from "@/server/services/bookings";
import { reviewsBy } from "@/server/services/trust";
import { requireActor } from "@/server/session";

export default async function SeekerReviews() {
  const [t, actor] = [await getTranslations(), await requireActor()];
  const [reviews, past] = await Promise.all([reviewsBy(actor.id), listBookings(actor, "seeker", "past")]);
  const open = past.filter((p) => p.b.status === "completed" && !reviews.some((r) => r.r.bookingId === p.b.id));
  return (
    <>
      <PageTitle title={t("dash.reviews")} />
      {open.length > 0 && <Section title={t("seeker.toReview")} sheet={false}><BookingList rows={open} as="seeker" tz={actor.timezone} /></Section>}
      {reviews.length ? <ReviewList rows={reviews} /> : <Empty title={t("seeker.reviewsEmpty")}>{t("seeker.reviewsEmptyBody")}</Empty>}
    </>
  );
}
