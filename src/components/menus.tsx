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
      <select value={locale} onChange={(e) => router.replace(`${path}${query.size ? `?${query}` : ""}`, { locale: e.target.value as "en" })} className="min-h-11 rounded-full bg-transparent pr-1 font-medium text-white">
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
    <div onKeyDown={(e) => { if (e.key === "Escape") setOpenOn(null); }}>
      <button type="button" aria-expanded={open} aria-controls="mobile-menu" onClick={() => setOpenOn(open ? null : path)} className="flex min-h-11 items-center gap-2 rounded-full px-3 font-medium text-white hover:bg-white/10">
        {open ? <X aria-hidden className="size-6" /> : <Menu aria-hidden className="size-6" />}<span className="max-sm:sr-only">{open ? t("common.close") : t("nav.menu")}</span>
      </button>
      <div id="mobile-menu" hidden={!open} className="absolute inset-x-0 top-[calc(100%+.5rem)] z-40 max-h-[calc(100dvh-6rem)] overflow-auto glass-solid arrive rounded-[1.75rem] px-5 pb-6 pt-3 text-white">{children}</div>
    </div>
  );
}
export function NavLink({ href, exact, children, count, countLabel, className = "", active: activeClass = "" }: { href: string; exact?: boolean; children: ReactNode; count?: number; countLabel?: string; className?: string; active?: string }) {
  const path = usePathname();
  const active = exact ? path === href : path === href || path.startsWith(`${href}/`);
  return (
    <Link href={href} aria-current={active ? "page" : undefined} className={`${className} ${active ? activeClass : ""}`}>
      {children}
      {!!count && <span className="ml-auto rounded-full bg-snow px-2 text-sm font-bold text-black"><span aria-hidden>{count}</span><span className="sr-only">{countLabel}</span></span>}
    </Link>
  );
}
/** The four places people go most, within reach of a thumb. Hidden while writing in a conversation. */
export function TabBar({ items, label }: { label: string; items: { href: string; label: string; exact?: boolean; count?: number; unread: string; icon: ReactNode }[] }) {
  const path = usePathname();
  if (!items.length || /^\/messages\/./.test(path)) return null;
  return (
    <nav aria-label={label} className="glass fixed inset-x-3 bottom-[max(.75rem,env(safe-area-inset-bottom))] z-40 grid auto-cols-fr grid-flow-col rounded-[1.75rem] p-1.5 lg:hidden">
      {items.map((i) => {
        const active = i.exact ? path === i.href : path === i.href || path.startsWith(`${i.href}/`);
        return (
          <Link key={i.href} href={i.href} aria-current={active ? "page" : undefined} className={`relative flex min-h-13 flex-col items-center justify-center gap-0.5 rounded-[1.35rem] px-1 text-xs font-medium transition-colors ${active ? "bg-white/12 text-white" : "text-soft"}`}>
            {i.icon}<span className="max-w-full truncate">{i.label}</span>
            {!!i.count && <span className="absolute left-[calc(50%+.35rem)] top-1 min-w-4.5 rounded-full bg-rose px-1 text-center text-[.7rem] font-bold leading-4.5 text-black"><span aria-hidden>{Math.min(i.count, 99)}</span><span className="sr-only">{i.unread}</span></span>}
          </Link>
        );
      })}
    </nav>
  );
}
