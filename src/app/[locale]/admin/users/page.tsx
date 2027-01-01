import { Field, FilterForm } from "@/components/filter-form";
import { Empty, PageTitle, Pagination, Status, Table } from "@/components/ui";
import { getPathname, Link } from "@/i18n/navigation";
import { formatDate } from "@/lib/format";
import { num, one, withQuery, type Query } from "@/lib/query";
import { adminPage } from "@/server/admin-page";
import { listUsers } from "@/server/services/admin";

const STATES = ["active", "restricted", "suspended", "deletion_pending", "deleted"] as const;
export default async function Users({ searchParams }: { searchParams: Query }) {
  const [{ actor, t, all, locale, tz }, sp] = [await adminPage(), await searchParams];
  const q = one(sp.q), status = STATES.find((s) => s === one(sp.status)), page = num(sp.page, 1, 100_000) ?? 1;
  const { rows, pages } = await listUsers(actor, { q, status, page });
  return (
    <>
      <PageTitle title={t("users")} />
      <FilterForm submit={all("common.search")} action={getPathname({ href: "/admin/users", locale: locale as "en" })}><Field label={t("searchUsers")}><input type="search" name="q" defaultValue={q} className="input" /></Field><Field label={t("status")}><select name="status" defaultValue={status ?? ""} className="input"><option value="">{t("allStatuses")}</option>{STATES.map((s) => <option key={s} value={s}>{t(`user.${s}`)}</option>)}</select></Field></FilterForm>
      {rows.length ? <Table label={t("users")} head={[t("name"), t("roles"), t("joined"), t("status")]} rows={rows.map((u) => ({ key: u.id, cells: [<div key="n"><Link href={`/admin/users/${u.id}`} className="link font-semibold">{u.name}</Link><p className="text-muted">{u.email}</p></div>, u.roles.map((r) => t(`role.${r}` as "role.seeker")).join(", "), formatDate(u.createdAt, locale, tz), <Status key="s" value={u.status} label={t(`user.${u.status}`)} />] }))} /> : <Empty title={t("noRows")} />}
      <Pagination page={page} pages={pages} href={(p) => withQuery("/admin/users", { q, status, page: p })} labels={{ nav: all("common.pages"), previous: all("common.previous"), next: all("common.next"), page: all("common.page", { page, pages }) }} />
    </>
  );
}
