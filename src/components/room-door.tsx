import { Video } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { getPathname } from "@/i18n/navigation";
import { formatDateTime } from "@/lib/format";
import type { Booking } from "@/server/services/bookings";
import { roomTimes } from "@/server/services/room";

/** The way into a session's room, or the time at which it opens. A plain link, because the room needs a page load of its own. */
export function RoomDoor({ b, tz }: { b: Booking; tz: string }) {
  const t = useTranslations("room"), locale = useLocale(), times = roomTimes(b);
  if (b.status !== "confirmed") return <p className="text-muted">{t("notConfirmed")}</p>;
  if (times.open) return <><a href={getPathname({ href: `/bookings/${b.id}/room`, locale: locale as "en" })} className="btn btn-primary"><Video aria-hidden className="size-5" />{t("enter")}</a><p className="mt-3 text-sm text-muted">{t("private")}</p></>;
  return <p className="text-muted">{times.over ? t("over") : t("opensAt", { date: formatDateTime(times.opensAt, locale, tz) })}</p>;
}
