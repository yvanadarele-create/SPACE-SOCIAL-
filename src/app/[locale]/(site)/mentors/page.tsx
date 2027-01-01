import { ChevronDown } from "lucide-react";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { DiscoveryAssistant } from "@/components/assistants";
import { MentorList, MentorRow } from "@/components/mentor-row";
import { SearchFilters } from "@/components/search-filters";
import { PublicPage } from "@/components/site";
import { Empty, Pagination } from "@/components/ui";
import { localized } from "@/i18n/messages";
import { Link } from "@/i18n/navigation";
import { LANGUAGES, languageName, weekdayName } from "@/lib/format";
import { CURRENCIES, isCurrency, toMinor } from "@/lib/money";
import { num, one, withQuery, type Query } from "@/lib/query";
import { searchMentors, type SearchInput } from "@/server/services/discovery";
import { activeCategories } from "@/server/services/mentors";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("search");
  return { title: t("title"), description: t("lead") };
}
const SORTS = ["relevance", "price", "rating", "newest"] as const;

export default async function Mentors({ searchParams }: { searchParams: Query }) {
  const [q, t, locale, categories] = await Promise.all([searchParams, getTranslations(), getLocale(), activeCategories()]);
  const currency = one(q.currency), maxPrice = num(q.maxPrice, 0, 10_000_000);
  const money = currency && isCurrency(currency) ? currency : undefined;
  const sort = SORTS.find((s) => s === one(q.sort));
  const input: SearchInput = {
    q: one(q.q)?.slice(0, 200), category: one(q.category), skill: one(q.skill)?.slice(0, 60), language: one(q.language), currency: money, maxPriceMinor: money && maxPrice !== undefined ? toMinor(maxPrice, money) : undefined,
    minYears: num(q.years, 1, 60), verified: one(q.verified) === "1", minRating: num(q.rating, 1, 5), weekday: num(q.day, 1, 7), withinDays: num(q.soon, 1, 28), sort, page: num(q.page, 1, 1000),
  };
  const r = await searchMentors(input);
  const kept = { q: input.q, category: input.category, skill: input.skill, language: input.language, currency: money, maxPrice: money ? maxPrice : undefined, years: input.minYears, verified: input.verified ? 1 : undefined, rating: input.minRating, soon: input.withinDays, day: input.weekday, sort };
  const any = { value: "", label: t("common.any") };
  const active = Object.entries(kept).filter(([k, v]) => v !== undefined && k !== "sort" && k !== "q").length;
  return (
    <PublicPage title={t("search.title")} lead={t("search.lead")}>
      <div className="grid gap-x-10 gap-y-8 lg:grid-cols-[17rem_1fr]">
        <SearchFilters key={JSON.stringify(kept)} active={active} values={Object.fromEntries(Object.entries(kept).map(([k, v]) => [k, v === undefined ? "" : String(v)]))} options={{
          category: [any, ...categories.map((c) => ({ value: c.slug, label: localized(c.name, locale) }))],
          language: [any, ...LANGUAGES.map((l) => ({ value: l, label: languageName(l, locale) }))],
          currency: [any, ...CURRENCIES.map((c) => ({ value: c, label: c }))],
          soon: [any, ...[3, 7, 14].map((n) => ({ value: String(n), label: t("search.within", { n }) }))],
          day: [any, ...[1, 2, 3, 4, 5, 6, 7].map((d) => ({ value: String(d), label: weekdayName(d, locale) }))],
          years: [any, ...[2, 5, 10, 20].map((n) => ({ value: String(n), label: String(n) }))],
          rating: [any, ...[3, 4].map((n) => ({ value: String(n), label: t("mentor.stars", { n }) }))],
          sort: SORTS.map((s) => ({ value: s, label: t(`search.${s === "rating" ? "ratingSort" : s}`) })),
        }} labels={Object.fromEntries((["q", "go", "filters", "apply", "clear", "category", "skill", "language", "currency", "maxPrice", "priceHint", "soon", "weekday", "years", "rating", "verified", "sort"] as const).map((k) => [k, t(`search.${k}`)]))} />
        <div className="min-w-0 lg:col-start-2">
          <details className="group mb-7 rounded-2xl border border-line px-5 py-3.5 open:bg-white/[.035]"><summary className="flex list-none items-center justify-between gap-4 font-medium [&::-webkit-details-marker]:hidden"><span>{t("search.describe")}</span><ChevronDown aria-hidden className="size-5 shrink-0 text-violet transition-transform duration-300 group-open:rotate-180" /></summary><div className="pb-2 pt-4"><DiscoveryAssistant /></div></details>
          <p role="status" className="mb-3 font-medium">{t("search.count", { n: r.total })}</p>
          {r.mentors.length ? <MentorList>{r.mentors.map((m) => <MentorRow key={m.id} mentor={m} />)}</MentorList>
            : <Empty title={t("search.empty")} action={<Link href="/mentors" className="btn btn-plain">{t("search.clear")}</Link>}>{t("search.emptyBody")}</Empty>}
          <Pagination page={r.page} pages={r.pages} href={(p) => withQuery("/mentors", { ...kept, page: p })} labels={{ nav: t("common.pagination"), previous: t("common.previous"), next: t("common.next"), page: t("common.page", { page: r.page, pages: r.pages }) }} />
          <p className="mt-6 max-w-[65ch] text-sm text-muted">{t("search.orderNote")}</p>
        </div>
      </div>
    </PublicPage>
  );
}
