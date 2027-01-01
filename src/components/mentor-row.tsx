import { useLocale, useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { Link } from "@/i18n/navigation";
import { formatMoney } from "@/lib/money";
import type { MentorCard, Reason } from "@/server/services/discovery";
import { Avatar, Rating, Verified } from "./ui";

export function Price({ mentor: m }: { mentor: Pick<MentorCard, "priceMinor" | "currency" | "sessionMinutes"> }) {
  const t = useTranslations(), locale = useLocale();
  return <><span className="wide text-lg font-bold">{m.priceMinor ? formatMoney(m.priceMinor, m.currency, locale) : t("common.free")}</span> <span className="text-sm text-muted">{t("mentor.perSession", { n: m.sessionMinutes })}</span></>;
}
/** One mentor as a line in a directory: who, what they know, what it costs. */
export function MentorRow({ mentor: m, reasons, aside }: { mentor: MentorCard; reasons?: Reason[]; aside?: ReactNode }) {
  const t = useTranslations();
  return (
    <li className="relative grid grid-cols-[auto_1fr] gap-x-4 gap-y-3 border-b border-line px-5 py-5 last:border-0 hover:bg-[#fbfaff] sm:grid-cols-[auto_1fr_auto] sm:px-6">
      <Avatar name={m.name} fileId={m.avatarFileId} size={64} />
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h3 className="text-lg"><Link href={`/mentors/${m.slug}`} className="after:absolute after:inset-0 hover:text-purple-deep">{m.name}</Link></h3>
          {m.verified && <Verified label={t("mentor.verified")} />}
        </div>
        <p className="mt-0.5">{m.headline}</p>
        {m.skills.length > 0 && <p className="mt-1.5 text-sm text-muted">{m.skills.slice(0, 5).join(", ")}</p>}
        {reasons && reasons.length > 0 && <div className="mt-2 text-sm"><span className="font-semibold">{t("mentor.why")}</span><ul className="mt-0.5 list-inside list-disc text-muted marker:text-gold">{reasons.map((r) => <li key={r}>{t(`reason.${r}`)}</li>)}</ul></div>}
      </div>
      <div className="col-start-2 flex flex-wrap items-baseline gap-x-5 gap-y-1 sm:col-start-3 sm:flex-col sm:items-end">
        <p><Price mentor={m} /></p>
        {m.ratingCount > 0 ? <p className="text-sm"><Rating value={m.rating100 / 100} label={t("mentor.stars", { n: m.rating100 / 100 })} text={t("mentor.reviewCount", { n: m.ratingCount })} /></p> : <p className="text-sm text-muted">{t("mentor.noReviews")}</p>}
        {aside && <div className="relative z-10">{aside}</div>}
      </div>
    </li>
  );
}
export const MentorList = ({ children }: { children: ReactNode }) => <ul className="sheet overflow-hidden">{children}</ul>;
