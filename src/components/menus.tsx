"use client";

import { Globe, Menu, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { Suspense, useState, type ReactNode } from "react";
import { Link, usePathname, useRouter } from "@/i18n/navigation";

const LOCALES = [["en", "English"], ["fr", "Français"]] as const;

function Switcher() {
  const t = useTranslations("nav");
  const locale = useLocale();
  const path = usePathname(), query = useSearchParams(), router = useRouter();
  return (
    <label className="relative flex items-center gap-1.5 text-white">
      <Globe aria-hidden className="size-4.5" /><span className="sr-only">{t("language")}</span>
      <select value={locale} onChange={(e) => router.replace(`${path}${query.size ? `?${query}` : ""}`, { locale: e.target.value as "en" })} className="min-h-11 rounded-md bg-cosmic pr-1 font-medium text-white">
        {LOCALES.map(([v, n]) => <option key={v} value={v} lang={v}>{n}</option>)}
      </select>
    </label>
  );
}
export const LanguageSwitcher = () => <Suspense><Switcher /></Suspense>;

/** The phone menu. It closes by itself when a link is followed. */
export function MobileMenu({ children }: { children: ReactNode }) {
  const t = useTranslations();
  const path = usePathname();
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn === path;
  return (
    <div className="lg:hidden" onKeyDown={(e) => { if (e.key === "Escape") setOpenOn(null); }}>
      <button type="button" aria-expanded={open} aria-controls="mobile-menu" onClick={() => setOpenOn(open ? null : path)} className="flex min-h-11 items-center gap-2 rounded-md px-2 font-medium text-white">
        {open ? <X aria-hidden className="size-6" /> : <Menu aria-hidden className="size-6" />}<span className={open ? "" : "max-[26rem]:sr-only"}>{open ? t("common.close") : t("nav.menu")}</span>
      </button>
      <div id="mobile-menu" hidden={!open} className="absolute inset-x-0 top-full z-40 max-h-[calc(100dvh-4rem)] overflow-auto border-t border-cosmic-2 bg-cosmic px-5 pb-8 pt-3 text-white shadow-xl">{children}</div>
    </div>
  );
}
export function NavLink({ href, exact, children, count, countLabel, className = "", active: activeClass = "" }: { href: string; exact?: boolean; children: ReactNode; count?: number; countLabel?: string; className?: string; active?: string }) {
  const path = usePathname();
  const active = exact ? path === href : path === href || path.startsWith(`${href}/`);
  return (
    <Link href={href} aria-current={active ? "page" : undefined} className={`${className} ${active ? activeClass : ""}`}>
      {children}
      {!!count && <span className="ml-auto rounded-full bg-gold px-2 text-sm font-bold text-cosmic"><span aria-hidden>{count}</span><span className="sr-only">{countLabel}</span></span>}
    </Link>
  );
}
