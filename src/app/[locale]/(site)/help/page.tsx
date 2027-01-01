import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { SupportAssistant } from "@/components/assistants";
import { ContactForm } from "@/components/contact-form";
import { PublicPage } from "@/components/site";
import { Status } from "@/components/ui";
import { loadMessages, normalizeLocale } from "@/i18n/messages";
import { formatDate } from "@/lib/format";
import { ticketsOf } from "@/server/services/trust";
import { getActor } from "@/server/session";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("help");
  return { title: t("title") };
}
export default async function Help() {
  const [t, locale, actor] = await Promise.all([getTranslations(), getLocale(), getActor()]);
  const articles = loadMessages(normalizeLocale(locale)).help.articles as Record<string, { q: string; a: string }>;
  const tickets = actor ? await ticketsOf(actor.id) : [];
  return (
    <PublicPage title={t("help.title")}>
      <div className="sheet mb-14 p-5 sm:p-7"><SupportAssistant articles={articles} form={<ContactForm source="assistant" />} /></div>
      <h2 className="text-2xl sm:text-3xl">{t("help.common")}</h2>
      <div className="mt-4 max-w-3xl border-b border-line">
        {Object.entries(articles).map(([id, a]) => <details key={id} className="group border-t border-line"><summary className="flex min-h-12 items-center justify-between gap-4 py-3 text-lg font-medium marker:content-none">{a.q}<span aria-hidden className="text-2xl leading-none text-purple group-open:rotate-45">+</span></summary><p className="max-w-[65ch] pb-5">{a.a}</p></details>)}
      </div>
      {tickets.length > 0 && (
        <section id="requests" className="mt-14"><h2 className="text-2xl sm:text-3xl">{t("help.yours")}</h2>
          <ul className="mt-4 max-w-3xl space-y-4">{tickets.map((k) => (
            <li key={k.id} className="sheet p-5"><div className="flex flex-wrap items-center gap-3"><strong>{t(`contact.topics.${k.topic}` as "contact.topics.other")}</strong><span className="text-sm text-muted">{formatDate(k.createdAt, locale)}</span><Status value={k.status === "open" ? "open" : "completed"} label={t(k.status === "open" ? "help.waiting" : "help.answered")} /></div>
              <p className="mt-2 whitespace-pre-line">{k.message}</p>{k.reply && <p className="mt-3 whitespace-pre-line border-l-4 border-emerald pl-4">{k.reply}</p>}</li>))}
          </ul>
        </section>
      )}
      <section id="write" className="mt-14 scroll-mt-24"><h2 className="mb-5 text-2xl sm:text-3xl">{t("help.writeTitle")}</h2><ContactForm /></section>
    </PublicPage>
  );
}
