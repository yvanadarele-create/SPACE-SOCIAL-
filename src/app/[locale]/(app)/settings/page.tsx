import { getLocale, getTranslations } from "next-intl/server";
import { changePassword, requestCorrection, requestDeletion, savePreferences, signOutEverywhere, unblockUser, updateConsent, updateNotifications, updateProfile } from "@/app/actions";
import { ActionForm, Check, Input, Modal, ModalCancel, Password, Select, Submit, Textarea } from "@/components/form";
import { PhotoForm } from "@/components/photo-form";
import { PreferencesForm } from "@/components/preferences";
import { PageTitle, Quiet, Section, Status } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { env } from "@/lib/env";
import { formatDate } from "@/lib/format";
import { getProfile, hasConsent } from "@/server/services/account";
import { listBlocked } from "@/server/services/blocks";
import { privacyHistory } from "@/server/services/privacy";
import { requireActor } from "@/server/session";

export default async function Settings() {
  const actor = await requireActor("/settings");
  const [t, c, r, locale, p, ai, product, blocked, history] = await Promise.all([getTranslations("settings"), getTranslations("common"), getTranslations(), getLocale(), getProfile(actor.id), hasConsent(actor.id, "ai_processing"), hasConsent(actor.id, "product_email"), listBlocked(actor.id), privacyHistory(actor.id)]);
  const mentor = actor.roles.includes("mentor");
  const zones = [...new Set([actor.timezone, "UTC", ...Intl.supportedValuesOf("timeZone")])];
  return (
    <>
      <PageTitle title={t("title")} />
      <Section title={t("profile")}>
        <PhotoForm name={actor.displayName} fileId={p?.avatarFileId ?? null} />
        <ActionForm action={updateProfile} className="mt-6 max-w-xl space-y-5 border-t border-line pt-6">
          <Input name="displayName" label={t("name")} maxLength={60} autoComplete="name" defaultValue={actor.displayName} />
          <Input name="country" label={t("country")} optional maxLength={60} autoComplete="country-name" defaultValue={p?.country ?? ""} />
          <Select name="timezone" label={t("timezone")} options={zones.map((z) => ({ value: z, label: z.replaceAll("_", " ") }))} defaultValue={actor.timezone} />
          <Select name="locale" label={t("language")} options={[{ value: "en", label: "English" }, { value: "fr", label: "Français" }]} defaultValue={actor.locale} />
          <div><p className="font-medium">{t("email")}</p><p>{actor.email}</p><p className="text-sm text-muted">{t("emailNote")}</p></div>
          <Submit>{c("save")}</Submit>
        </ActionForm>
      </Section>
      <Section id="preferences" title={t("preferences")}><PreferencesForm actor={actor} action={savePreferences}><Submit>{t("savePreferences")}</Submit></PreferencesForm></Section>
      <Section title={t("notifications")}>
        <ActionForm action={updateNotifications}><Check name="emailNotifications" label={t("emails")} defaultChecked={p?.emailNotifications} /><Check name="reminderNotifications" label={t("reminders")} defaultChecked={p?.reminderNotifications} /><p className="text-sm text-muted">{t("notifNote")}</p><Submit>{t("saveNotifications")}</Submit></ActionForm>
      </Section>
      <Section id="privacy" title={t("privacy")}>
        <h3 className="text-base">{t("visibility")}</h3><p className="mt-1 max-w-[65ch]">{t(mentor ? "visibilityMentor" : "visibilitySeeker")}</p>{mentor && <Link href="/mentor/profile" className="link">{t("manageProfile")}</Link>}
        <h3 className="mt-7 text-base">{t("consent")}</h3>
        <ActionForm action={updateConsent} className="mt-3 space-y-4"><Check name="ai" label={t("consentAi")} hint={env().AI_PROVIDER === "rules" ? `${t("consentAiNote")} ${t("consentAiOff")}` : t("consentAiNote")} defaultChecked={ai} /><Check name="product" label={t("consentProduct")} defaultChecked={product} /><Submit className="btn btn-plain">{t("saveConsent")}</Submit></ActionForm>
        <h3 className="mt-7 text-base">{t("blocked")}</h3>
        {blocked.length ? <ul className="mt-2 divide-y divide-line">{blocked.map((b) => <li key={b.id} className="flex items-center justify-between gap-3 py-2"><span>{b.name}</span><ActionForm action={unblockUser} hidden={{ userId: b.id }} className=""><Submit className="btn btn-plain btn-small" label={r("safety.unblockName", { name: b.name })}>{r("safety.unblock")}</Submit></ActionForm></li>)}</ul> : <Quiet>{t("noBlocked")}</Quiet>}
      </Section>
      <Section id="data" title={t("data")}>
        <div className="flex flex-wrap gap-2"><a href="/api/account/export" download className="btn btn-plain">{t("export")}</a>
          <Modal trigger={t("correction")} title={t("correction")}><ActionForm action={requestCorrection}><Textarea name="details" label={t("correctionHint")} maxLength={1000} /><div className="flex flex-wrap gap-2"><Submit>{t("sendCorrection")}</Submit><ModalCancel>{c("cancel")}</ModalCancel></div></ActionForm></Modal></div>
        <p className="mt-3 text-sm text-muted">{t("exportNote")}</p>
        {history.length > 0 && <><h3 className="mt-7 text-base">{t("history")}</h3><ul className="mt-2 divide-y divide-line">{history.map((h) => <li key={h.id} className="py-3"><div className="flex flex-wrap items-center justify-between gap-3"><span>{t(`kinds.${h.kind}`)}, {formatDate(h.createdAt, locale, actor.timezone)}</span><Status value={h.status} label={t(`states.${h.status}`)} /></div>{h.response && <p className="mt-1 text-muted">{h.response}</p>}</li>)}</ul></>}
      </Section>
      <Section title={t("security")}>
        <ActionForm action={changePassword} resetOnSuccess className="max-w-md space-y-5"><Password name="current" label={t("current")} autoComplete="current-password" /><Password name="password" label={t("newPassword")} hint={r("auth.passwordHint")} autoComplete="new-password" /><Submit className="btn btn-plain">{t("change")}</Submit></ActionForm>
        <ActionForm action={signOutEverywhere} className="mt-6 border-t border-line pt-6"><Submit className="btn btn-quiet">{t("others")}</Submit></ActionForm>
      </Section>
      {!mentor && <Section title={t("role")}><p>{t("roleBody")}</p><Link href="/become-a-mentor" className="btn btn-plain mt-4">{r("nav.become")}</Link></Section>}
      {actor.status !== "deletion_pending" && (
        <Section id="delete" title={t("delete")}>
          <p className="max-w-[65ch]">{t("deleteBody")}</p>
          <div className="mt-4"><Modal trigger={t("delete")} title={t("deleteConfirm")} className="btn btn-danger"><ActionForm action={requestDeletion}><p>{t("deleteBody")}</p><Password name="password" label={t("deletePassword")} autoComplete="current-password" /><Check name="understood" label={t("understood")} /><div className="flex flex-wrap gap-2"><Submit className="btn btn-danger">{t("delete")}</Submit><ModalCancel>{c("cancel")}</ModalCancel></div></ActionForm></Modal></div>
        </Section>
      )}
    </>
  );
}
