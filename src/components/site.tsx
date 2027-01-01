import { useTranslations } from "next-intl";
import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { signOut } from "@/app/actions";
import { Link } from "@/i18n/navigation";
import { env } from "@/lib/env";
import { LEGAL } from "@/lib/legal";
import { getActor } from "@/server/session";
import { Brand } from "./brand";
import { ActionForm, Submit } from "./form";
import { LanguageSwitcher, MobileMenu, NavLink } from "./menus";

const MAIN = [["/mentors", "find"], ["/how-it-works", "how"], ["/become-a-mentor", "become"], ["/about", "about"], ["/help", "help"]] as const;

export function SkipLink() {
  const t = useTranslations("nav");
  return <a href="#content" className="sr-only z-50 rounded-md bg-gold px-4 py-2 font-semibold text-cosmic focus:not-sr-only focus:absolute focus:left-3 focus:top-3">{t("skip")}</a>;
}
export async function SiteHeader() {
  const t = await getTranslations("nav");
  const actor = await getActor();
  const account = actor
    ? <Link href="/dashboard" className="btn btn-gold btn-small">{t("dashboard")}</Link>
    : <><Link href="/sign-in" className="btn btn-dark btn-small whitespace-nowrap">{t("signIn")}</Link><Link href="/sign-up" className="btn btn-gold btn-small whitespace-nowrap max-sm:!hidden">{t("signUp")}</Link></>;
  return (
    <header className="on-dark sticky top-0 z-40 bg-cosmic">
      <div className="wrap relative flex min-h-16 items-center gap-4">
        <Brand label={t("home")} />
        <nav aria-label={t("main")} className="ml-4 hidden flex-1 xl:flex">
          {MAIN.map(([href, k]) => <NavLink key={href} href={href} className="whitespace-nowrap rounded-md px-2.5 py-2 font-medium text-lilac hover:text-white" active="!text-white underline decoration-gold decoration-2 underline-offset-8">{t(k)}</NavLink>)}
        </nav>
        <div className="ml-auto flex items-center gap-2 xl:ml-0">
          <div className="hidden sm:block"><LanguageSwitcher /></div>{account}
          <div className="-mr-2 xl:hidden"><MobileMenu>
            <nav aria-label={t("main")} className="flex flex-col">{MAIN.map(([href, k]) => <NavLink key={href} href={href} className="border-b border-cosmic-2 py-3.5 text-lg font-medium">{t(k)}</NavLink>)}</nav>
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 sm:hidden"><LanguageSwitcher />{!actor && <Link href="/sign-up" className="btn btn-gold btn-small">{t("signUp")}</Link>}</div>
          </MobileMenu></div>
        </div>
      </div>
    </header>
  );
}
export async function SiteFooter() {
  const t = await getTranslations();
  const { CONTACT_EMAIL: email, OPERATOR_NAME: operator } = env();
  const col = "flex flex-col gap-2.5 [&_a]:w-fit [&_a]:py-0.5 [&_a:hover]:underline";
  return (
    <footer className="on-dark bg-cosmic text-lilac">
      <div className="wrap grid gap-10 py-14 md:grid-cols-[1.4fr_1fr_1.6fr]">
        <div><Brand label={t("nav.home")} /><p className="mt-4 max-w-[34ch]">{t("footer.line")}</p>
          <p className="mt-4"><Link href="/contact" className="font-medium text-white underline underline-offset-4">{t("nav.contact")}</Link></p>
          {email && <p className="mt-2">{t.rich("footer.write", { email: () => <a href={`mailto:${email}`} className="text-white underline underline-offset-4">{email}</a> } as never)}</p>}
          {operator && <p className="mt-2">{t("footer.operator", { name: operator })}</p>}
        </div>
        <nav aria-label={t("nav.platform")}><h2 className="mb-3 font-semibold text-white">{t("nav.platform")}</h2><div className={col}>{MAIN.map(([href, k]) => <Link key={href} href={href}>{t(`nav.${k}`)}</Link>)}</div></nav>
        <nav aria-label={t("nav.legal")}><h2 className="mb-3 font-semibold text-white">{t("nav.legal")}</h2><div className={`${col} sm:grid sm:grid-cols-2`}>{LEGAL.map((s) => <Link key={s} href={`/legal/${s}`}>{t(`legal.pages.${s}`)}</Link>)}</div></nav>
      </div>
      {env().APP_ENV !== "production" && <p className="wrap border-t border-cosmic-2 py-4 text-sm">{t("footer.review")}</p>}
    </footer>
  );
}
export function SignOutButton({ className }: { className?: string }) {
  const t = useTranslations("nav");
  return <ActionForm action={signOut} className=""><Submit className={className}>{t("signOut")}</Submit></ActionForm>;
}
export async function DevelopmentNote() {
  const t = await getTranslations("common");
  if (!env().SHOW_DEMO_NOTICE) return null;
  return <p className="bg-gold px-4 py-2 text-center text-sm font-semibold text-cosmic">{t("demo")}</p>;
}
export function PublicPage({ title, lead, children }: { title: ReactNode; lead?: ReactNode; children: ReactNode }) {
  return (
    <main id="content" className="wrap py-12 sm:py-16">
      <h1 className="max-w-[20ch] text-4xl sm:text-5xl">{title}</h1>
      {lead && <p className="mt-4 max-w-[60ch] text-lg text-muted">{lead}</p>}
      <div className="mt-10">{children}</div>
    </main>
  );
}
