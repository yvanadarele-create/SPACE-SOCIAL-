import { adminModeration } from "@/app/actions";
import { ActionForm, Submit, Textarea } from "@/components/form";
import { Pager } from "@/components/pager";
import { Badge, Empty, PageTitle, Section, Tabs } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { formatDateTime } from "@/lib/format";
import { num, one, type Query } from "@/lib/query";
import { adminPage } from "@/server/admin-page";
import { listModeration, STRIKE_DAYS, STRIKES_FOR_REVIEW } from "@/server/services/moderation";

const VIEWS = ["appeals", "stopped", "flagged", "done"] as const;
export default async function Moderation({ searchParams }: { searchParams: Query }) {
  const [{ actor, t, all, locale, tz }, sp] = [await adminPage(), await searchParams];
  const view = VIEWS.find((v) => v === one(sp.view)) ?? "appeals", page = num(sp.page, 1, 100_000) ?? 1;
  const { rows, pages } = await listModeration(actor, view, page);
  return (
    <>
      <PageTitle title={t("moderation")} lead={t("mod.lead", { n: STRIKES_FOR_REVIEW, days: STRIKE_DAYS })} />
      <Tabs label={t("moderation")} items={VIEWS.map((v) => ({ href: `/admin/moderation?view=${v}`, label: t(`mod.view.${v}`), active: v === view }))} />
      {rows.length ? rows.map(({ e, name, recent }) => (
        <Section key={e.id}>
          <div className="flex flex-wrap items-center gap-2"><h2 className="mr-2 text-xl"><Link href={`/admin/users/${e.userId}`} className="hover:text-violet">{name}</Link></h2><Badge tone={e.verdict === "blocked" ? "rose" : "sky"}>{t(`mod.verdict.${e.verdict}`)}</Badge>{recent > 0 && <Badge tone={recent >= STRIKES_FOR_REVIEW ? "rose" : "neutral"}>{t("mod.recent", { n: recent, days: STRIKE_DAYS })}</Badge>}</div>
          <p className="text-muted">{all(`guard.place.${e.place}`)}, {formatDateTime(e.createdAt, locale, tz)}</p>
          <blockquote className="mt-3 max-w-[70ch] whitespace-pre-line border-l-2 border-white/20 pl-4">{e.excerpt}</blockquote>
          <p className="mt-2 text-sm text-muted">{all("guard.why", { reasons: e.signals.map((s) => all(`guard.signal.${s}` as "guard.signal.phone")).join(", ") })}</p>
          {e.appeal && <p className="mt-4 max-w-[70ch] whitespace-pre-line"><span className="font-semibold">{t("mod.appeal")}: </span>{e.appeal}</p>}
          {e.status === "open" ? <ActionForm action={adminModeration} hidden={{ id: e.id }} className="mt-5 space-y-4 border-t border-line pt-5"><Textarea name="note" label={t(e.appeal ? "mod.noteAppeal" : "mod.note")} optional={!e.appeal} rows={2} maxLength={1000} /><p className="text-sm text-muted">{t(e.verdict === "blocked" && e.place === "message" ? "mod.deliverNote" : "mod.countNote")}</p><div className="flex flex-wrap gap-2"><Submit name="decision" value="confirm">{t("mod.confirm")}</Submit><Submit name="decision" value="overturn" className="btn btn-plain">{t("mod.overturn")}</Submit></div></ActionForm>
            : <p className="mt-4 border-t border-line pt-4"><span className="font-medium">{t(`mod.decided.${e.status as "confirmed" | "overturned"}`)}</span>{e.reviewNote && `: ${e.reviewNote}`}</p>}
        </Section>
      )) : <Empty title={t("mod.none")} />}
      <Pager path="/admin/moderation" query={{ view }} page={page} pages={pages} />
    </>
  );
}
