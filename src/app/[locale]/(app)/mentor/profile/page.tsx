import { getLocale, getTranslations } from "next-intl/server";
import { addExperience, addPortfolio, removeExperience, removePortfolio, saveMentorProfile, submitEvidence } from "@/app/actions";
import { OnboardingAssistant } from "@/components/assistants";
import { Confirm } from "@/components/confirm";
import { ActionForm, Choices, Input, Modal, ModalCancel, Select, Submit, Textarea } from "@/components/form";
import { PhotoForm } from "@/components/photo-form";
import { PublishPanel } from "@/components/publish-panel";
import { PageTitle, Section, Status, Verified } from "@/components/ui";
import { localized } from "@/i18n/messages";
import { env } from "@/lib/env";
import { LANGUAGES, languageName } from "@/lib/format";
import { CURRENCIES, toMajor } from "@/lib/money";
import { roomsOnSite } from "@/server/adapters/meeting";
import { getProfile } from "@/server/services/account";
import { activeCategories, getMentorWorkspace, OPTIONAL_STEPS, REQUIRED_STEPS } from "@/server/services/mentors";
import { requireMentor } from "@/server/session";

const KINDS = ["experience", "qualification", "achievement"] as const;
export default async function MentorProfile() {
  const actor = await requireMentor();
  const [t, c, d, m, locale, w, categories, person] = await Promise.all([getTranslations("mentorApp"), getTranslations("common"), getTranslations("dash"), getTranslations("mentor"), getLocale(), getMentorWorkspace(actor.id), activeCategories(), getProfile(actor.id)]);
  if (!w) return null;
  const p = w.profile;
  const add = (label: string) => <div className="flex flex-wrap gap-2"><Submit>{label}</Submit><ModalCancel>{c("cancel")}</ModalCancel></div>;
  const remove = (action: typeof removeExperience, id: string, title: string) => <Confirm danger action={action} hidden={{ id }} trigger={c("remove")} triggerLabel={`${c("remove")}: ${title}`} title={t("removeConfirm", { title })} body={action === removeExperience ? t("removeBody") : undefined} confirm={c("remove")} className="btn btn-quiet btn-small" />;
  return (
    <>
      <PageTitle title={d("profile")} />
      <PublishPanel w={w} needsReview={env().MENTOR_REVIEW_REQUIRED !== "false"} />
      <Section id="photo"><PhotoForm name={actor.displayName} fileId={person?.avatarFileId ?? null} /></Section>
      <Section id="basics" title={t("basics")}>
        <ActionForm action={saveMentorProfile} className="space-y-6">
          <Input name="headline" label={t("headline")} hint={t("headlineHint")} maxLength={120} defaultValue={p.headline} />
          <Textarea id="bio" name="bio" label={t("bio")} hint={t("bioHint")} rows={9} maxLength={3000} defaultValue={p.bio} />
          <Choices name="categoryIds" legend={t("categories")} options={categories.map((x) => ({ value: x.id, label: localized(x.name, locale) }))} defaultValue={w.categoryIds} />
          <Input name="skills" label={t("skills")} hint={t("skillsHint")} defaultValue={w.skills.map((s) => s.name).join(", ")} />
          <Choices name="languages" legend={t("languages")} options={LANGUAGES.map((l) => ({ value: l, label: languageName(l, locale) }))} defaultValue={p.languages} />
          <Input name="yearsExperience" type="number" inputMode="numeric" min={0} max={70} label={t("years")} optional className="max-w-48" defaultValue={p.yearsExperience ?? ""} />
          <h3 className="border-t border-line pt-6 text-lg">{t("sessionTitle")}</h3>
          <div className="grid gap-5 sm:grid-cols-2">
            <div className="flex gap-3"><Input name="price" type="number" inputMode="decimal" min={0} step="any" label={t("price")} hint={t("priceHint")} className="flex-1" defaultValue={p.priceMinor === null ? "" : toMajor(p.priceMinor, p.currency)} /><Select name="currency" label={t("currency")} className="w-28" options={CURRENCIES.map((x) => ({ value: x, label: x }))} defaultValue={p.currency} /></div>
            <Select name="sessionMinutes" label={t("duration")} options={[30, 45, 60, 90, 120].map((n) => ({ value: String(n), label: c("minutes", { n }) }))} defaultValue={String(p.sessionMinutes)} />
            <Input name="minNoticeHours" type="number" inputMode="numeric" min={1} max={168} label={t("notice")} defaultValue={p.minNoticeHours} />
            {roomsOnSite() ? <p className="text-sm text-muted">{t("roomsNote")}</p> : <Input name="meetingUrl" type="url" inputMode="url" label={t("meeting")} hint={t("meetingHint")} optional defaultValue={p.meetingUrl ?? ""} />}
          </div>
          <Submit>{c("save")}</Submit>
        </ActionForm>
      </Section>
      <Section><OnboardingAssistant steps={Object.fromEntries([...REQUIRED_STEPS, ...OPTIONAL_STEPS].map((s) => [s, t(`step.${s}`)]))} /></Section>

      <Section id="records" title={t("records")}>
        <p className="mb-5 text-muted">{t("recordsBody")}</p>
        {w.records.length > 0 && <ul className="mb-6 divide-y divide-line">{w.records.map((r) => <li key={r.id} className="flex items-start justify-between gap-4 py-3"><div><p className="font-semibold">{r.title} {r.verifiedAt && <Verified label={m("itemVerified")} />}</p><p className="text-muted">{[t(`kinds.${r.kind}`), r.organization, [r.startYear, r.endYear].filter(Boolean).join("–")].filter(Boolean).join(", ")}</p>{r.description && <p className="mt-1 max-w-[65ch] whitespace-pre-line">{r.description}</p>}</div>{remove(removeExperience, r.id, r.title)}</li>)}</ul>}
        <Modal trigger={t("addRecord")} title={t("records")}>
          <ActionForm action={addExperience}>
            <Select name="kind" label={t("kind")} options={KINDS.map((k) => ({ value: k, label: t(`kinds.${k}`) }))} /><Input name="title" label={t("recordTitle")} maxLength={120} /><Input name="organization" label={t("organization")} optional maxLength={120} />
            <div className="grid grid-cols-2 gap-3"><Input name="startYear" type="number" inputMode="numeric" label={t("from")} optional /><Input name="endYear" type="number" inputMode="numeric" label={t("to")} optional /></div>
            <Textarea name="description" label={t("description")} optional rows={3} maxLength={600} />{add(t("addRecord"))}
          </ActionForm>
        </Modal>
      </Section>

      <Section id="portfolio" title={t("portfolio")}>
        {w.portfolio.length > 0 && <ul className="mb-6 divide-y divide-line">{w.portfolio.map((r) => <li key={r.id} className="flex items-start justify-between gap-4 py-3"><div className="min-w-0"><p className="font-semibold">{r.url ? <a href={r.url} target="_blank" rel="noopener noreferrer nofollow" className="link">{r.title}</a> : r.title}</p>{r.description && <p className="max-w-[65ch] whitespace-pre-line">{r.description}</p>}</div>{remove(removePortfolio, r.id, r.title)}</li>)}</ul>}
        <Modal trigger={t("addRecord")} triggerLabel={`${t("addRecord")}: ${t("portfolio")}`} title={t("portfolio")}><ActionForm action={addPortfolio}><Input name="title" label={t("recordTitle")} maxLength={120} /><Input name="url" type="url" inputMode="url" label={t("link")} optional /><Textarea name="description" label={t("description")} optional rows={3} maxLength={600} />{add(t("addRecord"))}</ActionForm></Modal>
      </Section>

      <Section id="evidence" title={t("evidence")}>
        <p className="mb-5 max-w-[65ch] text-muted">{t("evidenceBody")}</p>
        {w.requests.length > 0 && <ul className="mb-6 divide-y divide-line">{w.requests.map((r) => <li key={r.id} className="py-3"><div className="flex flex-wrap items-center justify-between gap-3"><span className="font-medium">{r.claim}</span><Status value={r.status} label={t(`evidenceStatus.${r.status}`)} /></div>{r.reviewNote && <p className="mt-1 text-muted">{t("adminNote")}: {r.reviewNote}</p>}</li>)}</ul>}
        <Modal trigger={t("sendEvidence")} title={t("evidence")}>
          <ActionForm action={submitEvidence}>
            <Input name="claim" label={t("claim")} hint={t("claimHint")} maxLength={200} />
            <Select name="experienceId" label={t("about")} options={[{ value: "", label: t("general") }, ...w.records.map((r) => ({ value: r.id, label: r.title }))]} />
            <Input name="file" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" label={t("file")} hint={t("fileHint")} optional /><Input name="evidenceUrl" type="url" inputMode="url" label={t("link")} optional />{add(t("sendEvidence"))}
          </ActionForm>
        </Modal>
      </Section>
    </>
  );
}
