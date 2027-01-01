import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { formatDateTime } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { roomsOnSite } from "@/server/adapters/meeting";
import type { BookingRow } from "@/server/services/bookings";
import { RoomDoor } from "./room-door";
import { Avatar, Status } from "./ui";

/** The one thing a seeker needs first: who, when, and what is still to do. */
export function NextSession({ row: { b, mentorName, mentorAvatar }, tz }: { row: BookingRow; tz: string }) {
  const t = useTranslations(), locale = useLocale();
  const pay = ["accepted", "awaiting_payment"].includes(b.status);
  return (
    <section aria-labelledby="next-session" className="glass mb-12 rounded-[1.9rem] p-6 sm:p-8">
      <h2 id="next-session" className="text-base font-medium text-muted">{t("seeker.next")}</h2>
      <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-4">
        <Avatar name={mentorName} fileId={mentorAvatar} size={64} />
        <div className="min-w-0 flex-1 basis-56"><p className="text-2xl font-semibold tracking-tight">{mentorName}</p><p className="mt-0.5 first-letter:uppercase">{formatDateTime(b.startsAt, locale, tz)}</p></div>
        <Status value={b.status} label={t(`booking.status.${b.status}`)} />
      </div>
      {b.status === "confirmed" && roomsOnSite() && <div className="mt-6"><RoomDoor b={b} tz={tz} /></div>}
      <div className="mt-6 flex flex-wrap gap-2">
        {pay && <Link href={`/bookings/${b.id}`} className="btn btn-primary">{t("booking.pay")} ({formatMoney(b.priceMinor, b.currency, locale)})</Link>}
        <Link href={`/bookings/${b.id}`} className="btn btn-plain">{t("seeker.openSession")}</Link>
      </div>
    </section>
  );
}
