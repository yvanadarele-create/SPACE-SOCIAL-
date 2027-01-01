import { adminCorrection } from "@/app/actions";
import { ActionForm, Submit, Textarea } from "@/components/form";
import { Pager } from "@/components/pager";
import { Empty, PageTitle, Section, Status } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { formatDate } from "@/lib/format";
import { num, type Query } from "@/lib/query";
import { adminPage } from "@/server/admin-page";
import { listPrivacy } from "@/server/services/admin";

export default async function Privacy({ searchParams }: { searchParams: Query }) {
  const { actor, t, all, locale, tz } = await adminPage();
  const page = num((await searchParams).page, 1, 100_000) ?? 1;
  const { rows, pages } = await listPrivacy(actor, page);
  return (
    <>
      <PageTitle title={t("privacy")} />
      {rows.length ? rows.map(({ r, name }) => (
        <Section key={r.id}>
          <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-xl">{all(`settings.kinds.${r.kind}`)}</h2><Status value={r.status} label={all(`settings.states.${r.status}`)} /></div>
          <p className="text-muted"><Link href={`/admin/users/${r.userId}`} className="link">{name}</Link>{r.status === "pending" && <>, {t(r.kind === "deletion" ? "autoDelete" : "due", { date: formatDate(r.dueAt, locale, tz) })}</>}</p>
          {r.details && <p className="mt-3 max-w-[70ch] whitespace-pre-line">{r.details}</p>}
          {r.status === "pending" && r.kind === "correction" && <ActionForm action={adminCorrection} hidden={{ id: r.id }} className="mt-5 space-y-4 border-t border-line pt-5"><Textarea name="response" label={t("response")} rows={2} /><div className="flex flex-wrap gap-2"><Submit name="decision" value="done">{t("corrected")}</Submit><Submit name="decision" value="reject" className="btn btn-plain">{t("notCorrected")}</Submit></div></ActionForm>}
          {r.response && <p className="mt-4 border-t border-line pt-4">{r.response}</p>}
        </Section>
      )) : <Empty title={t("noPrivacy")} />}
      <Pager path="/admin/privacy" page={page} pages={pages} />
    </>
  );
}
