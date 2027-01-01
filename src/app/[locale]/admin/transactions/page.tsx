import { adminPayout, adminRefund, adminRetryRefund } from "@/app/actions";
import { PayoutDetails } from "@/components/admin";
import { ActionForm, Check, Input, Modal, ModalCancel, Select, Submit, Textarea } from "@/components/form";
import { Badge, Empty, Note, PageTitle, Pagination, Quiet, Section, Status, Table } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { num, withQuery, type Query } from "@/lib/query";
import { adminPage } from "@/server/admin-page";
import { listTransactions } from "@/server/services/admin";
import { reconcile } from "@/server/services/reconcile";

export default async function Transactions({ searchParams }: { searchParams: Query }) {
  const [{ actor, t, all, locale, tz }, sp] = [await adminPage(), await searchParams];
  const page = num(sp.page, 1, 100_000) ?? 1;
  const { payments, payouts, pages } = await listTransactions(actor, page);
  const { totals, problems } = await reconcile(actor);
  return (
    <>
      <PageTitle title={t("transactions")} />
      <Section title={t("book.title")} sheet={false}>
        {totals.length ? <div className="sheet divide-y divide-line">{totals.map((x) => <div key={`${x.currency}${x.isTest}`} className="p-5"><p className="mb-3 font-semibold">{x.currency} {x.isTest && <Badge>{all("seeker.testMark")}</Badge>}</p><dl className="grid grid-cols-2 gap-x-8 gap-y-3 sm:grid-cols-5">{(["received", "refunded", "commission", "owed", "paidOut"] as const).map((k) => <div key={k}><dt className="text-sm text-muted">{t(`book.${k}`)}</dt><dd className="font-semibold">{formatMoney(x[k], x.currency, locale)}</dd></div>)}</dl></div>)}</div> : <Quiet>{t("book.empty")}</Quiet>}
        {problems.length ? <ul className="mt-4 space-y-2">{problems.map((x) => <li key={x.check}><Note tone="rose"><span className="font-semibold">{t(`book.check.${x.check}`)} ({x.n})</span><span className="block break-all text-sm">{x.refs.join(", ")}</span></Note></li>)}</ul> : <p role="status" className="mt-4 text-mint">{t("book.ok")}</p>}
        <p className="mt-3 max-w-[70ch] text-sm text-muted">{t("book.note")}</p>
      </Section>
      <Section title={t("payouts")} sheet={false}>{payouts.length ? <ul className="sheet divide-y divide-line">{payouts.map(({ o, mentor }) => (
        <li key={o.id} className="flex flex-wrap items-start justify-between gap-4 p-5">
          <div><p className="text-lg font-semibold">{formatMoney(o.amountMinor, o.currency, locale)}</p><p>{mentor}</p><p className="text-sm text-muted">{formatDateTime(o.createdAt, locale, tz)}{o.reference && `, ${o.reference}`}</p></div>
          <div className="flex flex-col items-start gap-3"><Status value={o.status === "requested" ? "pending" : o.status} label={all(`payout.${o.status}`)} />
            {["requested", "processing"].includes(o.status) && <Modal trigger={t("update")} title={`${mentor}, ${formatMoney(o.amountMinor, o.currency, locale)}`} className="btn btn-plain btn-small"><div className="mb-5"><PayoutDetails mentorId={o.mentorId} label={t("showDetails")} note={t("detailsLogged")} /></div><ActionForm action={adminPayout} hidden={{ id: o.id }}><Select name="status" label={t("newStatus")} options={[{ value: "processing", label: t("markProcessing") }, { value: "paid", label: t("markPaid") }, { value: "failed", label: t("markFailed") }]} /><Input name="reference" label={t("reference")} optional maxLength={120} /><Check name="confirmed" label={t("payoutConfirmed")} /><Input name="note" label={t("note")} optional maxLength={500} /><div className="flex flex-wrap gap-2"><Submit>{t("update")}</Submit><ModalCancel>{all("common.cancel")}</ModalCancel></div></ActionForm></Modal>}</div>
        </li>))}</ul> : <Quiet>{t("noPayouts")}</Quiet>}</Section>
      <Section title={t("payments")} sheet={false}>
        {payments.length ? <Table label={t("payments")} head={[t("when"), t("amount"), t("provider"), t("status"), t("refund")]} rows={payments.map(({ p, refundStatus, canRefund }) => ({ key: p.id, cells: [formatDateTime(p.createdAt, locale, tz), formatMoney(p.amountMinor, p.currency, locale), <span key="p">{p.provider} {p.isTest && <Badge>{all("seeker.testMark")}</Badge>}</span>, <Status key="s" value={p.status} label={t(`payState.${p.status}`)} />, <div key="r" className="space-y-2">{refundStatus && <Status value={refundStatus} label={t(`payState.${refundStatus}` as "payState.failed")} />}{refundStatus === "failed" && <ActionForm action={adminRetryRefund} hidden={{ bookingId: p.bookingId }} className=""><Submit className="btn btn-plain btn-small">{t("retry")}</Submit></ActionForm>}{canRefund && !refundStatus && p.status === "succeeded" && <Modal trigger={t("refundNow")} title={t("refundTitle", { amount: formatMoney(p.amountMinor, p.currency, locale) })} className="btn btn-plain btn-small"><ActionForm action={adminRefund} hidden={{ bookingId: p.bookingId }}><p className="text-muted">{t("refundBody")}</p><Textarea name="reason" label={t("reason")} rows={2} maxLength={200} /><div className="flex flex-wrap gap-2"><Submit className="btn btn-danger">{t("refundNow")}</Submit><ModalCancel>{all("common.cancel")}</ModalCancel></div></ActionForm></Modal>}</div>] }))} /> : <Empty title={t("noRows")} />}
        <Pagination page={page} pages={pages} href={(p) => withQuery("/admin/transactions", { page: p })} labels={{ nav: all("common.pages"), previous: all("common.previous"), next: all("common.next"), page: all("common.page", { page, pages }) }} />
      </Section>
    </>
  );
}
