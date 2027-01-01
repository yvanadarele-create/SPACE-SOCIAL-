import { adminVerification } from "@/app/actions";
import { ActionForm, Submit, Textarea } from "@/components/form";
import { Pager } from "@/components/pager";
import { Empty, PageTitle, Section } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { formatDate } from "@/lib/format";
import { num, type Query } from "@/lib/query";
import { adminPage } from "@/server/admin-page";
import { listVerification } from "@/server/services/admin";

export default async function Verification({ searchParams }: { searchParams: Query }) {
  const { actor, t, locale, tz } = await adminPage();
  const page = num((await searchParams).page, 1, 100_000) ?? 1;
  const { rows, pages } = await listVerification(actor, page);
  return (
    <>
      <PageTitle title={t("verification")} />
      {rows.length ? rows.map(({ v, name, recordTitle, recordOrg }) => (
        <Section key={v.id}>
          <h2 className="text-xl">{v.claim}</h2>
          <p className="text-muted"><Link href={`/admin/users/${v.mentorId}`} className="link">{name}</Link>, {t("submittedOn", { date: formatDate(v.createdAt, locale, tz) })}</p>
          {recordTitle && <p className="mt-2">{t("relates", { title: [recordTitle, recordOrg].filter(Boolean).join(", ") })}</p>}
          <div className="mt-4 flex flex-wrap gap-2">{v.fileId && <a href={`/api/files/${v.fileId}`} target="_blank" rel="noopener noreferrer" className="btn btn-plain">{t("openFile")}</a>}{v.evidenceUrl && <a href={v.evidenceUrl} target="_blank" rel="noopener noreferrer nofollow" className="btn btn-plain">{t("openLink")}</a>}</div>
          <ActionForm action={adminVerification} hidden={{ id: v.id }} className="mt-5 space-y-4 border-t border-line pt-5"><Textarea name="note" label={t("noteMentor")} rows={2} maxLength={1000} /><div className="flex flex-wrap gap-2"><Submit name="decision" value="approve">{t("approve")}</Submit><Submit name="decision" value="reject" className="btn btn-plain">{t("reject")}</Submit></div></ActionForm>
        </Section>
      )) : <Empty title={t("noEvidence")} />}
      <Pager path="/admin/verification" page={page} pages={pages} />
    </>
  );
}
