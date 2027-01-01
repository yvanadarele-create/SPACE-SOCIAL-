import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { SessionRoom } from "@/components/session-room";
import { getPathname } from "@/i18n/navigation";
import { formatDateTime } from "@/lib/format";
import { roomsOnSite } from "@/server/adapters/meeting";
import { orNotFound, uuidOr404 } from "@/server/page";
import { getBooking } from "@/server/services/bookings";
import { roomTimes } from "@/server/services/room";
import { requireActor } from "@/server/session";

export const metadata: Metadata = { robots: { index: false }, referrer: "no-referrer" };
/** Opened with a full page load, because only this address may use the camera. */
export default async function Room({ params }: { params: Promise<{ id: string }> }) {
  const id = uuidOr404((await params).id);
  const [actor, t, locale] = [await requireActor(`/bookings/${id}`), await getTranslations("room"), await getLocale()];
  if (!roomsOnSite()) notFound();
  const { b, role, seekerName, mentorName } = await orNotFound(getBooking(actor, id));
  const times = roomTimes(b), other = role === "seeker" ? mentorName : seekerName;
  const back = getPathname({ href: `/bookings/${id}`, locale: locale as "en" });
  return (
    <main id="content" className="mx-auto flex min-h-dvh max-w-6xl flex-col px-4 py-5 sm:px-8">
      <SessionRoom bookingId={id} back={back} me={actor.displayName} other={other} open={times.open} when={formatDateTime(b.startsAt, locale, actor.timezone)}
        closedNote={b.status !== "confirmed" ? t("notConfirmed") : times.over ? t("over") : t("opensAt", { date: formatDateTime(times.opensAt, locale, actor.timezone) })} />
    </main>
  );
}
