import { readFile } from "node:fs/promises";
import { formatPercent } from "@/lib/money";
import { currentCommissionBps } from "@/server/services/commission";
import path from "node:path";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Note } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { env } from "@/lib/env";
import { formatDate } from "@/lib/format";
import { isLegal, LEGAL } from "@/lib/legal";
import { POLICY_VERSION } from "@/server/services/account";

type Props = { params: Promise<{ slug: string }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const t = await getTranslations("legal");
  return isLegal(slug) ? { title: t(`pages.${slug}`) } : {};
}
export default async function Legal({ params }: Props) {
  const { slug } = await params;
  if (!isLegal(slug)) notFound();
  const [t, locale, e] = [await getTranslations("legal"), await getLocale(), env()];
  const fee = formatPercent(await currentCommissionBps(), locale);
  const values: Record<string, string> = { operator: e.OPERATOR_NAME ?? t("missingOperator"), address: e.OPERATOR_ADDRESS ?? t("missingAddress"), email: e.CONTACT_EMAIL ?? t("missingEmail"), fee };
  const source = await readFile(path.join(process.cwd(), "content/legal", locale === "fr" ? "fr" : "en", `${slug}.md`), "utf8");
  const text = source.replace(/\{\{(\w+)\}\}/g, (_, k: string) => values[k] ?? "");
  return (
    <main id="content" className="wrap grid gap-10 py-12 sm:py-16 lg:grid-cols-[15rem_1fr]">
      <nav aria-label={t("title")} className="order-last lg:order-none"><ul className="space-y-1 lg:sticky lg:top-24">{LEGAL.map((s) => <li key={s}><Link href={`/legal/${s}`} aria-current={s === slug ? "page" : undefined} className={`block rounded-2xl px-3 py-2 ${s === slug ? "bg-purple-soft font-semibold text-violet" : "hover:bg-purple-soft"}`}>{t(`pages.${s}`)}</Link></li>)}</ul></nav>
      <div className="min-w-0 max-w-[70ch]">
        <h1 className="text-4xl sm:text-5xl">{t(`pages.${slug}`)}</h1>
        <p className="mb-6 mt-3 text-muted">{t("updated", { date: formatDate(new Date(`${POLICY_VERSION}T12:00:00Z`), locale, "UTC") })}</p>
        {e.LEGAL_REVIEWED === "false" && <Note tone="sky"><strong>{t("draftTitle")}.</strong> {t("draft")}</Note>}
        <div className="prose mt-8">
          <Markdown remarkPlugins={[remarkGfm]} components={{
            a: ({ href, children }) => <Link href={href ?? "/"}>{children}</Link>,
            table: ({ children }) => <div className="sheet my-5 overflow-x-auto" tabIndex={0} role="region" aria-label={t(`pages.${slug}`)}><table>{children}</table></div>,
          }}>{text}</Markdown>
        </div>
      </div>
    </main>
  );
}
