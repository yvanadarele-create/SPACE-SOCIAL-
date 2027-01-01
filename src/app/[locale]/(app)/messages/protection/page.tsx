import { getLocale, getTranslations } from "next-intl/server";
import { appealModeration } from "@/app/actions";
import { ActionForm, Modal, ModalCancel, Submit, Textarea } from "@/components/form";
import { Note, PageTitle, Quiet, Section, Status } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { formatDateTime } from "@/lib/format";
import { myModeration, STRIKE_DAYS, STRIKES_FOR_REVIEW, strikes } from "@/server/services/moderation";
import { requireActor } from "@/server/session";

export default async function Protection() {
  const actor = await requireActor("/messages/protection");
  const [t, locale, rows, n] = await Promise.all([getTranslations(), getLocale(), myModeration(actor), strikes(actor.id)]);
  return (
    <>
      <Link href="/messages" className="link">{t("msg.back")}</Link>
      <div className="mt-4"><PageTitle title={t("guard.title")} lead={t("guard.lead")} /></div>
      {n >= STRIKES_FOR_REVIEW && <div className="mb-8"><Note tone="rose">{t("guard.repeated", { n, days: STRIKE_DAYS })}</Note></div>}
      <Section title={t("guard.rules")}><ul className="list-inside list-disc space-y-1.5">{(["numbers", "links", "money", "limits"] as const).map((k) => <li key={k}>{t(`guard.rule.${k}`)}</li>)}</ul></Section>
      <Section title={t("guard.mine")} sheet={false}>{rows.length ? <ul className="sheet divide-y divide-line">{rows.map((r) => (
        <li key={r.id} className="p-5">
          <div className="flex flex-wrap items-start justify-between gap-3"><p className="text-sm text-muted">{t(`guard.place.${r.place}`)}, {formatDateTime(r.createdAt, locale, actor.timezone)}</p><Status value={r.status === "open" ? "open" : r.status === "overturned" ? "approved" : "rejected"} label={t(r.status === "open" && r.appeal ? "guard.state.appealed" : `guard.state.${r.status}`)} /></div>
          <p className="mt-2 whitespace-pre-line border-l-2 border-white/20 pl-4">{r.excerpt}</p>
          <p className="mt-2 text-sm text-muted">{t("guard.why", { reasons: r.signals.map((s) => t(`guard.signal.${s}` as "guard.signal.phone")).join(", ") })}</p>
          {r.appeal && <p className="mt-3 text-sm"><span className="text-muted">{t("guard.yourAppeal")}: </span>{r.appeal}</p>}
          {r.reviewNote && <p className="mt-1 text-sm"><span className="text-muted">{t("guard.answer")}: </span>{r.reviewNote}</p>}
          {!r.appeal && r.status !== "overturned" && <div className="mt-4"><Modal trigger={t("guard.appeal")} title={t("guard.appealTitle")} className="btn btn-plain btn-small"><ActionForm action={appealModeration} hidden={{ id: r.id }}><p className="text-muted">{t("guard.appealBody")}</p><Textarea name="text" label={t("guard.appealLabel")} rows={3} maxLength={1000} /><div className="flex flex-wrap gap-2"><Submit>{t("guard.appealSend")}</Submit><ModalCancel>{t("common.cancel")}</ModalCancel></div></ActionForm></Modal></div>}
        </li>))}</ul> : <Quiet>{t("guard.none")}</Quiet>}</Section>
    </>
  );
}
