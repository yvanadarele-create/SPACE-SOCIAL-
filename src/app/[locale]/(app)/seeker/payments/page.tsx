import { getLocale, getTranslations } from "next-intl/server";
import { Badge, Empty, PageTitle, Status, Table } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { formatDate } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { seekerTransactions } from "@/server/services/payments";
import { requireActor } from "@/server/session";

export default async function Payments() {
  const [t, locale, actor] = [await getTranslations(), await getLocale(), await requireActor()];
  const rows = await seekerTransactions(actor.id);
  return (
    <>
      <PageTitle title={t("dash.payments")} />
      {rows.length ? <Table label={t("dash.payments")} head={[t("seeker.date"), t("seeker.mentor"), t("seeker.amount"), t("seeker.status"), t("seeker.refundState")]} rows={rows.map((r) => ({ key: r.p.id, cells: [
        formatDate(r.p.createdAt, locale, actor.timezone), <Link key="l" href={`/bookings/${r.bookingId}`} className="link">{r.other}</Link>, <span key="a" className="whitespace-nowrap">{formatMoney(r.p.amountMinor, r.p.currency, locale)} {r.p.isTest && <Badge>{t("seeker.testMark")}</Badge>}</span>,
        <Status key="s" value={r.p.status} label={t(`admin.payState.${r.p.status}`)} />, r.refund ? <Status key="r" value={r.refund === "succeeded" ? "refunded" : "refund_pending"} label={t(`booking.payment.${r.refund === "succeeded" ? "refunded" : "refund_pending"}`)} /> : null,
      ] }))} /> : <Empty title={t("seeker.paymentsEmpty")}>{t("seeker.paymentsEmptyBody")}</Empty>}
    </>
  );
}
