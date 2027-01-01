import { adminApplication } from "@/app/actions";
import { ActionForm, Submit, Textarea } from "@/components/form";
import { Pager } from "@/components/pager";
import { Empty, PageTitle, Section } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { formatDate, languageName } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { num, type Query } from "@/lib/query";
import { adminPage } from "@/server/admin-page";
import { listApplications } from "@/server/services/admin";
import { getMentorWorkspace } from "@/server/services/mentors";

export default async function Applications({ searchParams }: { searchParams: Query }) {
  const { actor, t, all, locale, tz } = await adminPage();
  const page = num((await searchParams).page, 1, 100_000) ?? 1;
  const { rows, pages } = await listApplications(actor, page);
  const full = await Promise.all(rows.map(async (r) => ({ ...r, w: (await getMentorWorkspace(r.m.userId))! })));
  return (
    <>
      <PageTitle title={t("applications")} />
      {full.length ? full.map(({ m, name, country, w }) => (
        <Section key={m.userId}>
          <h2 className="text-xl"><Link href={`/admin/users/${m.userId}`} className="hover:text-violet">{name}</Link></h2>
          <p className="text-muted">{[country, m.submittedAt && t("submittedOn", { date: formatDate(m.submittedAt, locale, tz) })].filter(Boolean).join(", ")}</p>
          <p className="mt-3 text-lg font-medium">{m.headline}</p><p className="mt-2 max-w-[70ch] whitespace-pre-line">{m.bio}</p>
          <p className="mt-3">{w.skills.map((s) => s.name).join(", ")}</p>
          <p className="text-muted">{m.languages.map((l) => languageName(l, locale)).join(", ")}{m.priceMinor !== null && `, ${m.priceMinor ? formatMoney(m.priceMinor, m.currency, locale) : all("common.free")}`}</p>
          {w.records.length > 0 && <><h3 className="mt-5 text-base">{all("mentorApp.records")}</h3><ul className="mt-1 list-inside list-disc">{w.records.map((r) => <li key={r.id}>{[all(`mentorApp.kinds.${r.kind}`), r.title, r.organization, [r.startYear, r.endYear].filter(Boolean).join("–")].filter(Boolean).join(", ")}</li>)}</ul></>}
          <ActionForm action={adminApplication} hidden={{ id: m.userId }} className="mt-6 space-y-4 border-t border-line pt-5"><Textarea name="note" label={t("noteMentor")} rows={2} maxLength={1000} /><div className="flex flex-wrap gap-2"><Submit name="decision" value="approve">{t("approve")}</Submit><Submit name="decision" value="reject" className="btn btn-plain">{t("reject")}</Submit></div></ActionForm>
        </Section>
      )) : <Empty title={t("noApplications")} />}
      <Pager path="/admin/applications" page={page} pages={pages} />
    </>
  );
}
