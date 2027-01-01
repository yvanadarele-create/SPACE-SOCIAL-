import { adminTicket } from "@/app/actions";
import { ActionForm, Submit, Textarea } from "@/components/form";
import { Pager } from "@/components/pager";
import { Badge, Empty, PageTitle, Section, Tabs } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { num, one, type Query } from "@/lib/query";
import { adminPage } from "@/server/admin-page";
import { listTickets } from "@/server/services/admin";

export default async function Support({ searchParams }: { searchParams: Query }) {
  const [{ actor, t, all, locale, tz }, sp] = [await adminPage(), await searchParams];
  const view = one(sp.view) === "closed" ? "closed" : "open";
  const page = num(sp.page, 1, 100_000) ?? 1;
  const { rows, pages } = await listTickets(actor, view, page);
  return (
    <>
      <PageTitle title={t("support")} />
      <Tabs label={t("support")} items={(["open", "closed"] as const).map((v) => ({ href: `/admin/support?view=${v}`, label: t(v === "open" ? "filter.open" : "filter.resolved"), active: v === view }))} />
      {rows.length ? rows.map((r) => (
        <Section key={r.id}>
          <div className="flex flex-wrap items-center gap-2"><h2 className="mr-2 text-xl">{all(`contact.topics.${r.topic}` as "contact.topics.other")}</h2>{r.source === "assistant" && <Badge tone="purple">{t("viaAssistant")}</Badge>}</div>
          <p className="text-muted">{r.name}, {r.email}, {formatDateTime(r.createdAt, locale, tz)}</p>
          <p className="mt-3 max-w-[70ch] whitespace-pre-line">{r.message}</p>
          {r.status === "open" ? <ActionForm action={adminTicket} hidden={{ id: r.id }} className="mt-5 space-y-4 border-t border-line pt-5"><Textarea name="reply" label={t("reply")} rows={4} maxLength={3000} /><Submit>{t("sendReply")}</Submit></ActionForm> : <p className="mt-4 whitespace-pre-line border-t border-line pt-4">{r.reply}</p>}
        </Section>
      )) : <Empty title={t("noTickets")} />}
      <Pager path="/admin/support" query={{ view }} page={page} pages={pages} />
    </>
  );
}
