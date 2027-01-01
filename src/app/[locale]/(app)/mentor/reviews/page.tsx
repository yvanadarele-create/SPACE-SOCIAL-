import { getTranslations } from "next-intl/server";
import { ReviewList } from "@/components/review-list";
import { Empty, PageTitle } from "@/components/ui";
import { reviewsFor } from "@/server/services/trust";
import { requireMentor } from "@/server/session";

export default async function MentorReviews() {
  const [t, actor] = [await getTranslations(), await requireMentor()];
  const rows = await reviewsFor(actor.id);
  return <><PageTitle title={t("dash.reviews")} />{rows.length ? <ReviewList rows={rows} /> : <Empty title={t("mentorApp.noReviews")}>{t("mentorApp.noReviewsBody")}</Empty>}</>;
}
