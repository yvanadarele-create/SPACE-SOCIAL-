import { adminPayout, adminRetryRefund } from "@/app/actions";
import { PayoutDetails } from "@/components/admin";
import { ActionForm, Input, Modal, ModalCancel, Select, Submit } from "@/components/form";
import { Badge, Empty, PageTitle, Pagination, Quiet, Section, Status, Table } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { num, withQuery, type Query } from "@/lib/query";
import { adminPage } from "@/server/admin-page";
import { listTransactions } from "@/server/services/admin";

export default async function Transactions({ searchParams }: { searchParams: Query }) {
  const [{ actor, t, all, locale, tz }, sp] = [await adminPage(), await searchParams];
  const page = num(sp.page, 1, 100_000) ?? 1;
  const { payments, payouts, pages } = await listTransactions(actor, page);
  return (
    <>
      <PageTitle title={t("transactions")} />
      <Section title={t("payouts")} sheet={false}>{payouts.length ? <ul className="sheet divide-y divide-line">{payouts.map(({ o, mentor }) => (
        <li key={o.id} className="flex flex-wrap items-start justify-between gap-4 p-5">
          <div><p className="text-lg font-semibold">{formatMoney(o.amountMinor, o.currency, locale)}</p><p>{mentor}</p><p className="text-sm text-muted">{formatDateTime(o.createdAt, locale, tz)}{o.reference && `, ${o.reference}`}</p></div>
          <div className="flex flex-col items-start gap-3"><Status value={o.status === "requested" ? "pending" : o.status} label={all(`payout.${o.status}`)} />
            {["requested", "processing"].includes(o.status) && <Modal trigger={t("update")} title={`${mentor}, ${formatMoney(o.amountMinor, o.currency, locale)}`} className="btn btn-plain btn-small"><div className="mb-5"><PayoutDetails mentorId={o.mentorId} label={t("showDetails")} note={t("detailsLogged")} /></div><ActionForm action={adminPayout} hidden={{ id: o.id }}><Select name="status" label={t("newStatus")} options={[{ value: "processing", label: t("markProcessing") }, { value: "paid", label: t("markPaid") }, { value: "failed", label: t("markFailed") }]} /><Input name="reference" label={t("reference")} optional maxLength={120} /><Input name="note" label={t("note")} optional maxLength={500} /><div className="flex flex-wrap gap-2"><Submit>{t("update")}</Submit><ModalCancel>{all("common.cancel")}</ModalCancel></div></ActionForm></Modal>}</div>
        </li>))}</ul> : <Quiet>{t("noPayouts")}</Quiet>}</Section>
      <Section title={t("payments")} sheet={false}>
        {payments.length ? <Table label={t("payments")} head={[t("when"), t("amount"), t("provider"), t("status"), t("refund")]} rows={payments.map(({ p, refundStatus }) => ({ key: p.id, cells: [formatDateTime(p.createdAt, locale, tz), formatMoney(p.amountMinor, p.currency, locale), <span key="p">{p.provider} {p.isTest && <Badge>{all("seeker.testMark")}</Badge>}</span>, <Status key="s" value={p.status} label={t(`payState.${p.status}`)} />, refundStatus && <div key="r" className="space-y-2"><Status value={refundStatus} label={t(`payState.${refundStatus}` as "payState.failed")} />{refundStatus === "failed" && <ActionForm action={adminRetryRefund} hidden={{ bookingId: p.bookingId }} className=""><Submit className="btn btn-plain btn-small">{t("retry")}</Submit></ActionForm>}</div>] }))} /> : <Empty title={t("noRows")} />}
        <Pagination page={page} pages={pages} href={(p) => withQuery("/admin/transactions", { page: p })} labels={{ nav: all("common.pages"), previous: all("common.previous"), next: all("common.next"), page: all("common.page", { page, pages }) }} />
      </Section>
    </>
  );
}
