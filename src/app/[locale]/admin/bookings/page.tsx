import { Field, FilterForm } from "@/components/filter-form";
import { Empty, PageTitle, Pagination, Status, Table } from "@/components/ui";
import { getPathname } from "@/i18n/navigation";
import { formatDateTime } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { num, one, withQuery, type Query } from "@/lib/query";
import { adminPage } from "@/server/admin-page";
import { listAllBookings } from "@/server/services/admin";

const STATES = ["requested", "accepted", "awaiting_payment", "confirmed", "completed", "disputed", "declined", "cancelled", "refunded"] as const;
export default async function AdminBookings({ searchParams }: { searchParams: Query }) {
  const [{ actor, t, all, locale, tz }, sp] = [await adminPage(), await searchParams];
  const status = STATES.find((s) => s === one(sp.status)), page = num(sp.page, 1, 100_000) ?? 1;
  const { rows, pages } = await listAllBookings(actor, page, status);
  return (
    <>
      <PageTitle title={t("bookings")} />
      <FilterForm submit={all("common.filter")} action={getPathname({ href: "/admin/bookings", locale: locale as "en" })}><Field label={t("status")}><select name="status" defaultValue={status ?? ""} className="input"><option value="">{t("allStatuses")}</option>{STATES.map((s) => <option key={s} value={s}>{all(`booking.status.${s}`)}</option>)}</select></Field></FilterForm>
      {rows.length ? <Table label={t("bookings")} head={[t("when"), t("seeker"), t("mentor"), t("amount"), t("status"), t("payment")]} rows={rows.map((b) => ({ key: b.id, cells: [formatDateTime(b.startsAt, locale, tz), b.seeker, b.mentor, b.priceMinor ? formatMoney(b.priceMinor, b.currency, locale) : all("common.free"), <Status key="s" value={b.status} label={all(`booking.status.${b.status}`)} />, <Status key="p" value={b.paymentStatus} label={all(`booking.payment.${b.paymentStatus}`)} />] }))} /> : <Empty title={t("noRows")} />}
      <Pagination page={page} pages={pages} href={(p) => withQuery("/admin/bookings", { status, page: p })} labels={{ nav: all("common.pages"), previous: all("common.previous"), next: all("common.next"), page: all("common.page", { page, pages }) }} />
    </>
  );
}
