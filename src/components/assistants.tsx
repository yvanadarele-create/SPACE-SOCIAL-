"use client";

import { Sparkles } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState, type ReactNode } from "react";
import { askDiscovery, askOnboarding, askSupport } from "@/app/actions";
import { Link } from "@/i18n/navigation";
import { localized } from "@/lib/localized";
import type { DiscoveryAnswer, OnboardingAnswer, SupportAnswer } from "@/server/ai/agents";
import { ActionForm, Input, Submit, Textarea } from "./form";
import { MentorList, MentorRow } from "./mentor-row";

/** Every automated answer is framed by this, so it can never be mistaken for a person. */
export function AiAnswer({ provider, children }: { provider: string; children: ReactNode }) {
  const t = useTranslations("ai");
  return (
    <div role="status" className="mt-5 border-l-4 border-gold pl-4">
      <p className="mb-3 text-sm text-muted"><Sparkles aria-hidden className="mr-1 inline size-4 text-gold-deep" /><strong className="text-ink">{t("label")}.</strong> {t("notHuman")} {provider === "rules" ? t("byRules") : t("byModel")}</p>
      {children}
    </div>
  );
}
export function DiscoveryAssistant() {
  const t = useTranslations("ai"), locale = useLocale();
  const [a, setA] = useState<DiscoveryAnswer | null>(null);
  return (
    <div>
      <ActionForm action={askDiscovery} onSuccess={(d) => setA(d as DiscoveryAnswer)} className="space-y-3">
        <Textarea name="question" label={t("discovery")} hint={t("discoveryHint")} rows={2} maxLength={500} />
        <Submit>{t("ask")}</Submit>
      </ActionForm>
      {a && (
        <AiAnswer provider={a.provider}>
          <p className="mb-3">{a.categories.length ? t("understood", { areas: a.categories.map((c) => localized(c.name, locale)).join(", ") }) : t("noArea")}</p>
          {a.results.length ? <MentorList>{a.results.map((r) => <MentorRow key={r.mentor.id} mentor={r.mentor} reasons={r.reasons} />)}</MentorList> : <p className="font-medium">{t("noMatch")}</p>}
          <p className="mt-4"><Link href="/contact" className="link font-medium">{t("human")}</Link></p>
        </AiAnswer>
      )}
    </div>
  );
}
export function SupportAssistant({ articles, form }: { articles: Record<string, { q: string; a: string }>; form: ReactNode }) {
  const t = useTranslations("ai");
  const [a, setA] = useState<SupportAnswer | null>(null);
  return (
    <div>
      <ActionForm action={askSupport} onSuccess={(d) => setA(d as SupportAnswer)} className="space-y-3">
        <Input name="question" label={t("support")} hint={t("supportHint")} maxLength={500} />
        <Submit>{t("supportAsk")}</Submit>
      </ActionForm>
      {a && (
        <AiAnswer provider={a.provider}>
          {a.text && <p className="mb-3">{a.text}</p>}
          {!a.text && a.articles.map((id) => <div key={id} className="mb-4"><h3 className="text-base">{articles[id].q}</h3><p className="mt-1">{articles[id].a}</p></div>)}
          {a.articles.length > 0 && <p className="text-sm text-muted">{t("sources")}</p>}
          {a.escalate ? <><p className="mb-5 mt-3 font-medium">{t("escalate")}</p>{form}</> : <p className="mt-3"><a href="#write" className="link font-medium">{t("human")}</a></p>}
        </AiAnswer>
      )}
    </div>
  );
}
export function OnboardingAssistant({ steps }: { steps: Record<string, string> }) {
  const t = useTranslations("ai");
  const [a, setA] = useState<OnboardingAnswer | null>(null);
  const [copied, setCopied] = useState(false);
  return (
    <div>
      <h2 className="text-lg">{t("onboarding")}</h2>
      <p className="mt-1 text-sm text-muted">{t("onboardingBody")}</p>
      <ActionForm action={askOnboarding} className="mt-3" onSuccess={(d) => { setA(d as OnboardingAnswer); setCopied(false); }}><Submit className="btn btn-plain btn-small">{t("check")}</Submit></ActionForm>
      {a && (
        <AiAnswer provider={a.provider}>
          {a.missing.length > 0 && <><h3 className="text-base">{t("missing")}</h3><ul className="mb-3 list-inside list-disc">{a.missing.map((m) => <li key={m}>{steps[m]}</li>)}</ul></>}
          {a.tips.length > 0 && <><h3 className="text-base">{t("tips")}</h3><ul className="mb-3 list-inside list-disc">{a.tips.map((m) => <li key={m}>{t(`tip.${m}` as never)}</li>)}</ul></>}
          {!a.missing.length && !a.tips.length && <p>{t("complete")}</p>}
          {a.draft && <><h3 className="text-base">{t("draft")}</h3><p className="my-2 whitespace-pre-line rounded-lg bg-paper p-3">{a.draft}</p>
            <button type="button" className="btn btn-plain btn-small" onClick={() => { const el = document.getElementById("bio") as HTMLTextAreaElement | null; if (el) { el.value = a.draft!; setCopied(true); el.focus(); } }}>{t("useDraft")}</button>{copied && <p role="status" className="mt-2 text-sm font-medium">{t("copied")}</p>}</>}
        </AiAnswer>
      )}
    </div>
  );
}
