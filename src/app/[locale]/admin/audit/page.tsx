import { Field, FilterForm } from "@/components/filter-form";
import { Empty, PageTitle, Pagination, Table } from "@/components/ui";
import { getPathname } from "@/i18n/navigation";
import { formatDateTime } from "@/lib/format";
import { num, one, withQuery, type Query } from "@/lib/query";
import { adminPage } from "@/server/admin-page";
import { listAudit } from "@/server/services/admin";

export default async function Audit({ searchParams }: { searchParams: Query }) {
  const [{ actor, t, all, locale, tz }, sp] = [await adminPage(), await searchParams];
  const event = one(sp.event), page = num(sp.page, 1, 100_000) ?? 1;
  const { rows, pages } = await listAudit(actor, page, event);
  return (
    <>
      <PageTitle title={t("audit")} />
      <FilterForm submit={all("common.filter")} action={getPathname({ href: "/admin/audit", locale: locale as "en" })}><Field label={t("eventFilter")}><input name="event" defaultValue={event} placeholder="auth." className="input" /></Field></FilterForm>
      {rows.length ? <Table label={t("audit")} head={[t("when"), t("event"), t("who"), t("target")]} rows={rows.map(({ a, actor: who }) => ({ key: a.id, cells: [formatDateTime(a.createdAt, locale, tz), <code key="e" className="text-sm">{a.event}</code>, who ?? t("system"), a.targetType && <span key="t" className="text-sm text-muted">{a.targetType} {a.targetId?.slice(0, 8)}</span>] }))} /> : <Empty title={t("noRows")} />}
      <Pagination page={page} pages={pages} href={(p) => withQuery("/admin/audit", { event, page: p })} labels={{ nav: all("common.pages"), previous: all("common.previous"), next: all("common.next"), page: all("common.page", { page, pages }) }} />
    </>
  );
}
