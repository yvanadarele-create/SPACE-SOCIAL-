import { useLocale, useTranslations } from "next-intl";
import { formatDate } from "@/lib/format";
import { Rating } from "./ui";

export function ReviewList({ rows }: { rows: { r: { id: string; rating: number; comment: string; createdAt: Date }; other: string }[] }) {
  const t = useTranslations("mentor"), locale = useLocale();
  return <ul className="sheet">{rows.map(({ r, other }) => <li key={r.id} className="border-b border-line p-5 last:border-0"><div className="flex flex-wrap items-center gap-x-3"><Rating value={r.rating} label={t("stars", { n: r.rating })} /><strong>{other}</strong><span className="text-sm text-muted">{formatDate(r.createdAt, locale)}</span></div><p className="mt-1 max-w-[65ch] whitespace-pre-line">{r.comment}</p></li>)}</ul>;
}
