"use client";

import { Search, SlidersHorizontal } from "lucide-react";
import { useState } from "react";
import { Link, useRouter } from "@/i18n/navigation";
import { Input, Select } from "./form";

type Options = Record<"category" | "language" | "currency" | "soon" | "day" | "years" | "rating" | "sort", { value: string; label: string }[]>;
/** A plain address-bar form: results can be bookmarked and shared, and it works before scripts load. */
export function SearchFilters({ values, options, labels: l, active }: { values: Record<string, string>; options: Options; labels: Record<string, string>; active: number }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  return (
    <form method="get" role="search" aria-label={l.go} onSubmit={(e) => {
      e.preventDefault();
      const s = new URLSearchParams([...new FormData(e.currentTarget)].filter((p): p is [string, string] => typeof p[1] === "string" && p[1].trim() !== "" && !(p[0] === "sort" && p[1] === "relevance")));
      router.push(`/mentors${s.size ? `?${s}` : ""}`);
    }} className="contents">
      <div className="glass flex flex-wrap items-end gap-2 rounded-[1.75rem] p-4 sm:p-5 lg:col-span-2">
        <Input name="q" label={l.q} defaultValue={values.q} optional={false} maxLength={200} className="flex-1 basis-60" />
      <div className="flex gap-2 max-sm:w-full">
        <button type="submit" className="btn btn-primary min-h-[2.9rem] max-sm:flex-1"><Search aria-hidden className="size-4.5" />{l.go}</button>
        <button type="button" aria-expanded={open} aria-controls="filters" onClick={() => setOpen(!open)} className="btn btn-plain min-h-[2.9rem] lg:hidden"><SlidersHorizontal aria-hidden className="size-4.5" />{l.filters}{active > 0 && ` (${active})`}</button>
      </div>
      </div>
      <div id="filters" className={`${open ? "" : "max-lg:hidden"} space-y-4 self-start lg:col-start-1`}>
        <Select name="category" label={l.category} options={options.category} defaultValue={values.category} />
        <Input name="skill" label={l.skill} defaultValue={values.skill} />
        <Select name="language" label={l.language} options={options.language} defaultValue={values.language} />
        <div className="grid grid-cols-[6rem_1fr] items-end gap-3"><Select name="currency" label={l.currency} options={options.currency} defaultValue={values.currency} /><Input name="maxPrice" label={l.maxPrice} type="number" inputMode="numeric" min={0} defaultValue={values.maxPrice} /></div>
        <p className="!mt-1.5 text-sm text-muted">{l.priceHint}</p>
        <Select name="soon" label={l.soon} options={options.soon} defaultValue={values.soon} />
        <Select name="day" label={l.weekday} options={options.day} defaultValue={values.day} />
        <Select name="years" label={l.years} options={options.years} defaultValue={values.years} />
        <Select name="rating" label={l.rating} options={options.rating} defaultValue={values.rating} />
        <label className="flex items-center gap-3"><input type="checkbox" name="verified" value="1" defaultChecked={values.verified === "1"} className="size-5 accent-purple" />{l.verified}</label>
        <Select name="sort" label={l.sort} options={options.sort} defaultValue={values.sort || "relevance"} />
        <div className="flex flex-wrap gap-2"><button type="submit" className="btn btn-plain">{l.apply}</button><Link href="/mentors" className="btn btn-quiet">{l.clear}</Link></div>
      </div>
    </form>
  );
}
