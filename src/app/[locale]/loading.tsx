import { useTranslations } from "next-intl";

/** The outline of a page, so that nothing jumps when the real one arrives. */
export default function Loading() {
  const t = useTranslations("common");
  return (
    <div role="status" className="wrap py-16 sm:py-24">
      <span className="sr-only">{t("loading")}…</span>
      <div className="skeleton h-12 w-2/3 max-w-md" /><div className="skeleton mt-5 h-5 w-full max-w-xl" />
      <div className="sheet mt-12 divide-y divide-line">{[1, 2, 3].map((n) => <div key={n} className="flex items-center gap-5 p-6"><div className="skeleton size-14 shrink-0 !rounded-full" /><div className="flex-1 space-y-3"><div className="skeleton h-5 w-1/3" /><div className="skeleton h-4 w-3/4" /></div></div>)}</div>
    </div>
  );
}
