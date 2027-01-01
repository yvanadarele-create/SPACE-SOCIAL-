import { useLocale, useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { Link } from "@/i18n/navigation";
import { formatDateTime } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import type { BookingRow } from "@/server/services/bookings";
import { Avatar, Status } from "./ui";

export function BookingList({ rows, as, tz, actions }: { rows: BookingRow[]; as: "seeker" | "mentor"; tz: string; actions?: (r: BookingRow) => ReactNode }) {
  const t = useTranslations(), locale = useLocale();
  return (
    <ul className="sheet overflow-hidden">
      {rows.map((r) => {
        const name = as === "seeker" ? r.mentorName : r.seekerName;
        return (
          <li key={r.b.id} className="relative flex flex-wrap items-center gap-x-4 gap-y-3 border-b border-line px-5 py-4 last:border-0 hover:bg-[#fbfaff]">
            <Avatar name={name} fileId={as === "seeker" ? r.mentorAvatar : r.seekerAvatar} size={44} />
            <div className="min-w-0 flex-1 basis-48">
              <Link href={`/bookings/${r.b.id}`} className="font-semibold after:absolute after:inset-0 hover:text-purple-deep">{name}</Link>
              <p className="text-muted">{formatDateTime(r.b.startsAt, locale, tz)}</p>
              {actions && <p className="mt-1 line-clamp-2 max-w-[60ch]">{r.b.description}</p>}
            </div>
            <div className="flex flex-wrap items-center gap-3"><span>{r.b.priceMinor ? formatMoney(r.b.priceMinor, r.b.currency, locale) : t("common.free")}</span><Status value={r.b.status} label={t(`booking.status.${r.b.status}`)} /></div>
            {actions && <div className="relative z-10 flex flex-wrap gap-2">{actions(r)}</div>}
          </li>
        );
      })}
    </ul>
  );
}
