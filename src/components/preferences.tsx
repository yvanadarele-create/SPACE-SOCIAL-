import { getLocale, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { localized } from "@/i18n/messages";
import { LANGUAGES, languageName } from "@/lib/format";
import { CURRENCIES, toMajor } from "@/lib/money";
import type { Actor } from "@/server/actor";
import { getPreferences } from "@/server/services/account";
import { activeCategories } from "@/server/services/mentors";
import { ActionForm, Choices, Input, Select, type FormAction } from "./form";

export async function PreferencesForm({ actor, action, children }: { actor: Actor; action: FormAction; children: ReactNode }) {
  const [t, locale, categories, p] = await Promise.all([getTranslations(), getLocale(), activeCategories(), getPreferences(actor.id)]);
  return (
    <ActionForm action={action} className="space-y-7">
      <Choices name="categoryIds" legend={t("onboarding.interests")} options={categories.map((c) => ({ value: c.id, label: localized(c.name, locale) }))} defaultValue={p?.categoryIds} />
      <Input name="goal" label={t("onboarding.goal")} hint={t("onboarding.goalHint")} optional maxLength={300} defaultValue={p?.goal ?? ""} />
      <Choices name="languages" legend={t("onboarding.languages")} options={LANGUAGES.map((l) => ({ value: l, label: languageName(l, locale) }))} defaultValue={p?.languages ?? [actor.locale]} />
      <div className="flex max-w-md gap-3"><Input name="budget" type="number" inputMode="decimal" min={0} label={t("onboarding.budget")} optional className="flex-1" defaultValue={p?.budgetMinor && p.currency ? toMajor(p.budgetMinor, p.currency) : ""} /><Select name="currency" label={t("mentorApp.currency")} options={CURRENCIES.map((c) => ({ value: c, label: c }))} defaultValue={p?.currency ?? "XOF"} className="w-28" /></div>
      {children}
    </ActionForm>
  );
}
