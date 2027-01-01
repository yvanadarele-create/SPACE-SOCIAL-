import { Bell } from "lucide-react";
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
import { Brand } from "./brand";
import { ActionForm, Submit } from "./form";
import { LanguageSwitcher, MobileMenu, NavLink } from "./menus";
import { DevelopmentNote, SignOutButton, SkipLink } from "./site";

export type Item = { href: string; label: string; exact?: boolean; count?: number };
const item = "flex items-center gap-2 rounded-lg px-3 py-2.5 font-medium text-lilac hover:bg-cosmic-2 hover:text-white";

/** The frame around every signed-in page: a side menu on wide screens, the same menu behind a button on phones. */
export async function Shell({ title, items, extra, notices, unread, children }: { title: string; items: Item[]; extra?: ReactNode; notices?: ReactNode; unread: number; children: ReactNode }) {
  const t = await getTranslations();
  const nav = <nav aria-label={title} className="flex flex-col gap-0.5">{items.map((i) => <NavLink key={i.href} href={i.href} exact={i.exact} count={i.count} countLabel={t("nav.unread", { n: i.count ?? 0 })} className={item} active="bg-cosmic-2 !text-white shadow-[inset_3px_0_0_var(--color-gold)]">{i.label}</NavLink>)}</nav>;
  const bell = <Link href="/notifications" className="relative flex size-11 items-center justify-center rounded-md text-white hover:bg-cosmic-2"><Bell aria-hidden className="size-5" /><span className="sr-only">{t("nav.notifications")}{unread ? `, ${t("nav.unread", { n: unread })}` : ""}</span>{unread > 0 && <span aria-hidden className="absolute right-1 top-1 min-w-5 rounded-full bg-fuchsia px-1 text-center text-xs font-bold leading-5 text-cosmic">{Math.min(unread, 99)}</span>}</Link>;
  const foot = <div className="mt-4 space-y-1 border-t border-cosmic-2 pt-4">{extra}<SignOutButton className={`${item} w-full`} /></div>;
  return (
    <div className="lg:grid lg:grid-cols-[17rem_1fr]">
      <SkipLink />
      <div className="on-dark sticky top-0 z-40 bg-cosmic lg:h-dvh lg:overflow-y-auto">
        <div className="relative flex min-h-16 items-center gap-2 px-4 lg:flex-col lg:items-stretch lg:px-5 lg:py-5">
          <div className="flex flex-1 items-center justify-between lg:flex-none"><span className="max-[24rem]:[&_span]:hidden"><Brand label={t("nav.home")} /></span>{bell}</div>
          <div className="lg:hidden"><MobileMenu>{nav}{foot}<div className="mt-3 px-3"><LanguageSwitcher /></div></MobileMenu></div>
          <div className="mt-5 hidden lg:block">{nav}{foot}<div className="mt-3 px-3"><LanguageSwitcher /></div></div>
        </div>
      </div>
      <div className="min-w-0"><DevelopmentNote />{notices}<main id="content" className="mx-auto max-w-5xl px-5 py-8 sm:px-8 sm:py-12">{children}</main></div>
    </div>
  );
}
export async function AppShell({ actor, view, children }: { actor: Actor; view: "seeker" | "mentor"; children: ReactNode }) {
  const [t, locale, unread, chats, requests] = await Promise.all([getTranslations(), getLocale(), unreadNotifications(actor.id), unreadConversations(actor.id), view === "mentor" ? listBookings(actor, "mentor", "requests") : []]);
  const d = (k: string) => t(`dash.${k}` as "dash.overview");
  const messages = { href: "/messages", label: d("messages"), count: chats };
  const items: Item[] = view === "mentor" ? [
    { href: "/mentor", label: d("overview"), exact: true }, { href: "/mentor/profile", label: d("profile") }, { href: "/mentor/requests", label: d("requests"), count: requests.length }, { href: "/mentor/sessions", label: d("sessions") }, messages,
    { href: "/mentor/availability", label: d("availability") }, { href: "/mentor/earnings", label: d("earnings") }, { href: "/mentor/reviews", label: d("reviews") }, { href: "/settings", label: d("settings") },
  ] : [
    { href: "/seeker", label: d("overview"), exact: true }, { href: "/mentors", label: d("discover") }, { href: "/seeker/bookings", label: d("bookings") }, messages,
    { href: "/seeker/saved", label: d("saved") }, { href: "/seeker/payments", label: d("payments") }, { href: "/seeker/reviews", label: d("reviews") }, { href: "/settings", label: d("settings") },
  ];
  const deletion = actor.status === "deletion_pending" ? (await privacyHistory(actor.id)).find((r) => r.kind === "deletion" && r.status === "pending") : null;
  const bar = "flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3 sm:px-8";
  const extra = (
    <>
      {actor.roles.includes("mentor") ? (
        <ActionForm action={switchView} className="mb-3 px-3">
          <p id="view-label" className="mb-1.5 text-sm text-lilac">{d("view")}</p>
          <div role="group" aria-labelledby="view-label" className="grid grid-cols-2 gap-1 rounded-lg bg-cosmic-2 p-1">
            {(["seeker", "mentor"] as const).map((v) => <button key={v} type="submit" name="view" value={v} aria-pressed={view === v} className={`min-h-10 rounded-md font-semibold ${view === v ? "bg-gold text-cosmic" : "text-white"}`}>{d(v === "seeker" ? "asSeeker" : "asMentor")}</button>)}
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
        {!actor.emailVerified && <div className={`${bar} bg-gold-soft`}><p className="flex-1 basis-60">{t("auth.verifyBanner", { email: actor.email })}</p><ActionForm action={resendVerification} className=""><Submit className="btn btn-plain btn-small">{t("auth.resend")}</Submit></ActionForm></div>}
        {actor.status === "restricted" && <p className={`${bar} bg-fuchsia-soft`}>{d("restricted")}</p>}
        {deletion && <div className={`${bar} bg-fuchsia-soft`}><p className="flex-1 basis-60">{t("dash.deleting", { date: formatDate(deletion.dueAt, locale, actor.timezone) })}</p><ActionForm action={cancelDeletion} className=""><Submit className="btn btn-plain btn-small">{d("keep")}</Submit></ActionForm></div>}
        {env().PAYMENT_PROVIDERS.includes("test") && <p className={`${bar} bg-purple-soft text-sm`}>{t("common.testPayments")}</p>}
      </>
    }>{children}</Shell>
  );
}
