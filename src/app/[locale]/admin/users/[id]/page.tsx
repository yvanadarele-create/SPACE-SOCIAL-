import { adminSetStatus } from "@/app/actions";
import { ActionForm, Modal, ModalCancel, Select, Submit, Textarea } from "@/components/form";
import { PageTitle, Quiet, Section, Status } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { formatDate, formatDateTime } from "@/lib/format";
import { adminPage } from "@/server/admin-page";
import { orNotFound, uuidOr404 } from "@/server/page";
import { getUser } from "@/server/services/admin";
import { moderationOf } from "@/server/services/moderation";

export default async function User({ params }: { params: Promise<{ id: string }> }) {
  const { actor, t, all, locale, tz } = await adminPage();
  const x = await orNotFound(getUser(actor, uuidOr404((await params).id)));
  const events = await moderationOf(actor, x.u.id);
  const can = x.u.id !== actor.id && !x.roles.includes("admin") && !["deleted", "deletion_pending"].includes(x.u.status);
  return (
    <>
      <Link href="/admin/users" className="link">{t("users")}</Link>
      <div className="mt-4"><PageTitle title={x.p.displayName} lead={x.u.email}>{x.m?.published && <Link href={`/mentors/${x.m.slug}`} className="btn btn-plain">{all("mentorApp.viewPublic")}</Link>}</PageTitle></div>
      <Section>
        <dl className="grid gap-5 sm:grid-cols-3">{([[t("status"), <Status key="s" value={x.u.status} label={t(`user.${x.u.status}`)} />], [t("roles"), x.roles.map((r) => t(`role.${r}`)).join(", ")], [t("joined"), formatDate(x.u.createdAt, locale, tz)], [t("emailState"), x.u.emailVerified ? all("common.yes") : all("common.no")], [t("bookingsCount"), x.bookings]] as const).map(([k, v]) => <div key={k}><dt className="text-sm text-muted">{k}</dt><dd className="mt-0.5 font-medium">{v}</dd></div>)}</dl>
        {can && <div className="mt-6 border-t border-line pt-5"><Modal trigger={t("changeStatus")} title={t("statusConfirm")}><ActionForm action={adminSetStatus} hidden={{ id: x.u.id }}><p className="text-muted">{t("statusHelp")}</p><Select name="status" label={t("newStatus")} defaultValue={x.u.status} options={(["active", "restricted", "suspended"] as const).map((s) => ({ value: s, label: t(`user.${s}`) }))} /><Textarea name="reason" label={t("reason")} rows={3} /><div className="flex flex-wrap gap-2"><Submit className="btn btn-danger">{t("applyStatus")}</Submit><ModalCancel>{all("common.cancel")}</ModalCancel></div></ActionForm></Modal></div>}
      </Section>
      <Section title={t("reportsAbout")}>{x.reports.length ? <ul className="divide-y divide-line">{x.reports.map((r) => <li key={r.id} className="flex flex-wrap justify-between gap-3 py-3 first:pt-0"><div><p className="font-medium">{all(`safety.reasons.${r.reason}` as "safety.reasons.other")}</p>{r.details && <p>{r.details}</p>}<p className="text-sm text-muted">{formatDate(r.createdAt, locale, tz)}</p></div><Status value={r.status} label={t(`filter.${r.status}`)} /></li>)}</ul> : <Quiet>{t("noReports")}</Quiet>}</Section>
      {events.length > 0 && <Section title={t("moderation")}><ul className="divide-y divide-line">{events.map((e) => <li key={e.id} className="flex flex-wrap justify-between gap-3 py-3 first:pt-0"><div><p className="whitespace-pre-line">{e.excerpt}</p><p className="text-sm text-muted">{all(`guard.place.${e.place}`)}, {formatDate(e.createdAt, locale, tz)}</p></div><Status value={e.status === "overturned" ? "approved" : e.status === "confirmed" ? "rejected" : "open"} label={all(`guard.state.${e.status}`)} /></li>)}</ul></Section>}
      <Section title={t("actions")}>{x.actions.length ? <ul className="divide-y divide-line">{x.actions.map((a) => <li key={a.id} className="py-3 first:pt-0"><p className="font-medium"><code className="text-sm">{a.action}</code></p>{a.reason && <p>{a.reason}</p>}<p className="text-sm text-muted">{formatDateTime(a.createdAt, locale, tz)}</p></li>)}</ul> : <Quiet>{t("noRows")}</Quiet>}</Section>
    </>
  );
}
