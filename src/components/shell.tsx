import { Bell, CalendarDays, CircleDollarSign, Clock, House, Inbox, type LucideIcon, MessageCircle, Search, Settings, Star, Bookmark, CreditCard, UserRound } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { cancelDeletion, resendVerification, switchView } from "@/app/actions";
import { Link } from "@/i18n/navigation";
import { env } from "@/lib/env";
import { formatDate } from "@/lib/format";
import { isAdmin, type Actor } from "@/server/actor";
import { unreadNotifications } from "@/server/notify";
import { listBookings } from "@/server/services/bookings";
import { unreadConversations } from "@/server/services/messaging";
import { privacyHistory } from "@/server/services/privacy";
import { Arrive } from "./arrive";
import { Brand } from "./brand";
import { ActionForm, Submit } from "./form";
import { Live } from "./live";
import { LanguageSwitcher, MobileMenu, NavLink, TabBar } from "./menus";
import { DevelopmentNote, SignOutButton, SkipLink } from "./site";

export type Item = { href: string; label: string; exact?: boolean; count?: number; icon?: LucideIcon; /** Also shown in the bar at the bottom of a phone. */ tab?: string };
const item = "flex items-center gap-3 rounded-2xl px-3.5 py-2.5 font-medium text-soft transition-colors duration-200 hover:bg-white/8 hover:text-white";

/** The frame around every signed-in page: a side menu on wide screens, the same menu behind a button on phones. */
export async function Shell({ title, items, extra, notices, unread, children }: { title: string; items: Item[]; extra?: ReactNode; notices?: ReactNode; unread: number; children: ReactNode }) {
  const t = await getTranslations();
  const nav = <nav aria-label={title} className="flex flex-col gap-0.5">{items.map((i) => <NavLink key={i.href} href={i.href} exact={i.exact} count={i.count} countLabel={t("nav.unread", { n: i.count ?? 0 })} className={item} active="bg-white/12 !text-white">{i.icon && <i.icon aria-hidden className="size-5" strokeWidth={1.75} />}{i.label}</NavLink>)}</nav>;
  const bell = <Link href="/notifications" className="relative flex size-11 items-center justify-center rounded-full text-white hover:bg-white/10"><Bell aria-hidden className="size-5" /><span className="sr-only">{t("nav.notifications")}{unread ? `, ${t("nav.unread", { n: unread })}` : ""}</span>{unread > 0 && <span aria-hidden className="absolute right-1 top-1 min-w-5 rounded-full bg-rose px-1 text-center text-xs font-bold leading-5 text-black">{Math.min(unread, 99)}</span>}</Link>;
  const foot = <div className="mt-4 space-y-1 border-t border-line pt-4">{extra}<SignOutButton className={`${item} w-full`} /></div>;
  return (
    <div className="lg:grid lg:grid-cols-[18.5rem_1fr]">
      <SkipLink /><Live />
      <div className="sticky top-3 z-40 px-3 lg:h-[calc(100dvh-1.5rem)] lg:pr-0">
        <div className="glass relative flex min-h-15 items-center gap-1 rounded-full py-1.5 pl-3 pr-2 lg:h-full lg:flex-col lg:items-stretch lg:overflow-y-auto lg:rounded-[1.9rem] lg:p-4">
          <div className="flex flex-1 items-center justify-between lg:flex-none"><span className="max-[24rem]:[&_span]:hidden"><Brand label={t("nav.home")} /></span>{bell}</div>
          <div className="lg:hidden"><MobileMenu>{nav}{foot}<div className="mt-3 px-3"><LanguageSwitcher /></div></MobileMenu></div>
          <div className="mt-5 hidden flex-1 lg:block">{nav}{foot}<div className="mt-3 px-3"><LanguageSwitcher /></div></div>
        </div>
      </div>
      <div className="min-w-0"><DevelopmentNote />{notices}<main id="content" className="mx-auto max-w-5xl px-5 pb-32 pt-10 sm:px-8 sm:pt-14 lg:pb-16"><Arrive>{children}</Arrive></main></div>
      <TabBar label={t("nav.quick")} items={items.filter((i) => i.tab).map((i) => ({ href: i.href, exact: i.exact, label: i.tab!, count: i.count, unread: t("nav.unread", { n: i.count ?? 0 }), icon: i.icon && <i.icon aria-hidden className="size-5.5" strokeWidth={1.75} /> }))} />
    </div>
  );
}
export async function AppShell({ actor, view, children }: { actor: Actor; view: "seeker" | "mentor"; children: ReactNode }) {
  const [t, locale, unread, chats, requests] = await Promise.all([getTranslations(), getLocale(), unreadNotifications(actor.id), unreadConversations(actor.id), view === "mentor" ? listBookings(actor, "mentor", "requests") : []]);
  const d = (k: string) => t(`dash.${k}` as "dash.overview");
  const messages = { href: "/messages", label: d("messages"), count: chats, icon: MessageCircle, tab: t("nav.tabs.messages") };
  const items: Item[] = view === "mentor" ? [
    { href: "/mentor", label: d("overview"), exact: true, icon: House, tab: t("nav.tabs.home") }, { href: "/mentor/profile", label: d("profile"), icon: UserRound }, { href: "/mentor/requests", label: d("requests"), count: requests.length, icon: Inbox, tab: t("nav.tabs.requests") }, { href: "/mentor/sessions", label: d("sessions"), icon: CalendarDays, tab: t("nav.tabs.sessions") }, messages,
    { href: "/mentor/availability", label: d("availability"), icon: Clock }, { href: "/mentor/earnings", label: d("earnings"), icon: CircleDollarSign }, { href: "/mentor/reviews", label: d("reviews"), icon: Star }, { href: "/settings", label: d("settings"), icon: Settings },
  ] : [
    { href: "/seeker", label: d("overview"), exact: true, icon: House, tab: t("nav.tabs.home") }, { href: "/mentors", label: d("discover"), icon: Search, tab: t("nav.tabs.discover") }, { href: "/seeker/bookings", label: d("bookings"), icon: CalendarDays, tab: t("nav.tabs.sessions") }, messages,
    { href: "/seeker/saved", label: d("saved"), icon: Bookmark }, { href: "/seeker/payments", label: d("payments"), icon: CreditCard }, { href: "/seeker/reviews", label: d("reviews"), icon: Star }, { href: "/settings", label: d("settings"), icon: Settings },
  ];
  const deletion = actor.status === "deletion_pending" ? (await privacyHistory(actor.id)).find((r) => r.kind === "deletion" && r.status === "pending") : null;
  const bar = "mx-3 mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl px-5 py-3";
  const extra = (
    <>
      {actor.roles.includes("mentor") ? (
        <ActionForm action={switchView} className="mb-3 px-3">
          <p id="view-label" className="mb-1.5 text-sm text-soft">{d("view")}</p>
          <div role="group" aria-labelledby="view-label" className="grid grid-cols-2 gap-1 rounded-full bg-white/8 p-1">
            {(["seeker", "mentor"] as const).map((v) => <button key={v} type="submit" name="view" value={v} aria-pressed={view === v} className={`min-h-10 rounded-full font-semibold transition-colors ${view === v ? "bg-snow text-black" : "text-white"}`}>{d(v === "seeker" ? "asSeeker" : "asMentor")}</button>)}
          </div>
        </ActionForm>
      ) : <Link href="/become-a-mentor" className={item}>{t("nav.become")}</Link>}
      {isAdmin(actor) && <Link href="/admin" className={item}>{t("nav.admin")}</Link>}
      <Link href="/help" className={item}>{t("nav.help")}</Link>
    </>
  );
  return (
    <Shell title={d(view === "mentor" ? "mentorNav" : "seekerNav")} items={items} unread={unread} extra={extra} notices={
      <>
        {!actor.emailVerified && <div className={`${bar} bg-sky-soft`}><p className="flex-1 basis-60">{t("auth.verifyBanner", { email: actor.email })}</p><ActionForm action={resendVerification} className=""><Submit className="btn btn-plain btn-small">{t("auth.resend")}</Submit></ActionForm></div>}
        {actor.status === "restricted" && <p className={`${bar} bg-rose-soft`}>{d("restricted")}</p>}
        {deletion && <div className={`${bar} bg-rose-soft`}><p className="flex-1 basis-60">{t("dash.deleting", { date: formatDate(deletion.dueAt, locale, actor.timezone) })}</p><ActionForm action={cancelDeletion} className=""><Submit className="btn btn-plain btn-small">{d("keep")}</Submit></ActionForm></div>}
        {env().PAYMENT_PROVIDERS.includes("test") && <p className={`${bar} bg-purple-soft text-sm`}>{t("common.testPayments")}</p>}
      </>
    }>{children}</Shell>
  );
}
