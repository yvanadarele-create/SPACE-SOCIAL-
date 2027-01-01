import { adminDispute } from "@/app/actions";
import { ActionForm, Choices, Modal, ModalCancel, Submit, Textarea } from "@/components/form";
import { Pager } from "@/components/pager";
import { Empty, PageTitle, Section, Status } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { num, type Query } from "@/lib/query";
import { adminPage } from "@/server/admin-page";
import { listDisputes } from "@/server/services/admin";

export default async function Disputes({ searchParams }: { searchParams: Query }) {
  const { actor, t, all, locale, tz } = await adminPage();
  const page = num((await searchParams).page, 1, 100_000) ?? 1;
  const { rows, pages } = await listDisputes(actor, page);
  return (
    <>
      <PageTitle title={t("disputes")} />
      {rows.length ? rows.map(({ d, b, seeker, mentor, openedBy }) => (
        <Section key={d.id}>
          <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-xl">{t("between", { seeker, mentor })}</h2><Status value={d.status === "open" ? "open" : "completed"} label={t(`disputeStatus.${d.status}`)} /></div>
          <p className="text-muted">{formatDateTime(b.startsAt, locale, tz)}, {formatMoney(b.priceMinor, b.currency, locale)}</p>
          <p className="mt-3 font-medium">{t("openedBy", { name: openedBy })}</p><p className="max-w-[70ch] whitespace-pre-line">{d.reason}</p>
          <p className="mt-3 max-w-[70ch] whitespace-pre-line border-l-2 border-white/20 pl-4">{b.description}</p>
          {d.status === "open" ? <div className="mt-5"><Modal trigger={t("resolution")} title={t("disputeConfirm")} className="btn btn-primary"><ActionForm action={adminDispute} hidden={{ id: d.id }}><p className="text-muted">{t("disputeConfirmBody")}</p><Choices type="radio" name="decision" legend={t("resolution")} options={[{ value: "refund", label: t("refundSeeker") }, { value: "release", label: t("releaseMentor") }]} /><Textarea name="resolution" label={t("reason")} rows={3} /><div className="flex flex-wrap gap-2"><Submit>{all("common.save")}</Submit><ModalCancel>{all("common.cancel")}</ModalCancel></div></ActionForm></Modal></div> : <p className="mt-4 border-t border-line pt-4">{d.resolution}</p>}
        </Section>
      )) : <Empty title={t("noDisputes")} />}
      <Pager path="/admin/disputes" page={page} pages={pages} />
    </>
  );
}
