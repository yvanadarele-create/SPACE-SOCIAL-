import { adminReport } from "@/app/actions";
import { ActionForm, Check, Submit, Textarea } from "@/components/form";
import { Pager } from "@/components/pager";
import { Badge, Empty, PageTitle, Section, Tabs } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { formatDateTime } from "@/lib/format";
import { num, one, type Query } from "@/lib/query";
import { adminPage } from "@/server/admin-page";
import { listReports } from "@/server/services/admin";

const VIEWS = ["open", "resolved", "dismissed"] as const;
export default async function Reports({ searchParams }: { searchParams: Query }) {
  const [{ actor, t, all, locale, tz }, sp] = [await adminPage(), await searchParams];
  const view = VIEWS.find((v) => v === one(sp.view)) ?? "open";
  const page = num(sp.page, 1, 100_000) ?? 1;
  const { rows, pages } = await listReports(actor, view, page);
  return (
    <>
      <PageTitle title={t("reports")} />
      <Tabs label={t("reports")} items={VIEWS.map((v) => ({ href: `/admin/reports?view=${v}`, label: t(`filter.${v}`), active: v === view }))} />
      {rows.length ? rows.map(({ r, target, reporter }) => (
        <Section key={r.id}>
          <div className="flex flex-wrap items-center gap-2"><h2 className="mr-2 text-xl">{all(`safety.reasons.${r.reason}` as "safety.reasons.other")}</h2><Badge tone={r.severity >= 3 ? "rose" : r.severity === 2 ? "sky" : "neutral"}>{t("severity." + `s${Math.min(3, Math.max(1, r.severity))}` as "severity.s1")}</Badge>{r.automated && <Badge tone="purple">{t("automated")}</Badge>}</div>
          <p className="text-muted">{[target && t("aboutUser", { name: target }), reporter && t("by", { name: reporter }), formatDateTime(r.createdAt, locale, tz)].filter(Boolean).join(", ")}</p>
          {r.automated && <p className="mt-2 text-sm">{t("automatedNote")}</p>}
          {r.details && <p className="mt-3 max-w-[70ch] whitespace-pre-line">{r.details}</p>}
          {r.excerpt && <blockquote className="mt-3 max-w-[70ch] whitespace-pre-line border-l-2 border-white/20 pl-4">{r.excerpt}</blockquote>}
          {r.targetUserId && <p className="mt-3"><Link href={`/admin/users/${r.targetUserId}`} className="link">{t("openUser")}</Link></p>}
          {r.status === "open" ? <ActionForm action={adminReport} hidden={{ id: r.id }} className="mt-5 space-y-4 border-t border-line pt-5"><Textarea name="resolution" label={t("resolution")} rows={2} />{r.targetType === "review" && <Check name="hideReview" label={t("hideReview")} />}<div className="flex flex-wrap gap-2"><Submit name="decision" value="resolved">{t("resolve")}</Submit><Submit name="decision" value="dismissed" className="btn btn-plain">{t("dismiss")}</Submit></div></ActionForm> : <p className="mt-4 border-t border-line pt-4">{r.resolution}</p>}
        </Section>
      )) : <Empty title={t("noReports")} />}
      <Pager path="/admin/reports" query={{ view }} page={page} pages={pages} />
    </>
  );
}
