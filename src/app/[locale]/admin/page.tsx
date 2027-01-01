import { PageTitle, Quiet, Section } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { adminPage } from "@/server/admin-page";
import { overview } from "@/server/services/admin";

export default async function AdminOverview() {
  const { actor, t, locale } = await adminPage();
  const { totals, queues } = await overview(actor);
  const waiting = (Object.entries(queues) as [keyof typeof queues, number][]).filter(([, n]) => n > 0);
  return (
    <>
      <PageTitle title={t("title")} />
      <Section title={t("waiting")} sheet={false}>{waiting.length ? <ul className="sheet overflow-hidden">{waiting.map(([k, n]) => <li key={k} className="relative flex items-center justify-between border-b border-line px-5 py-4 last:border-0 hover:bg-[#fbfaff]"><Link href={`/admin/${k}`} className="font-semibold after:absolute after:inset-0 hover:text-purple-deep">{t(k)}</Link><span className="wide text-xl font-bold">{n}</span></li>)}</ul> : <Quiet>{t("nothing")}</Quiet>}</Section>
      <Section title={t("activity")}><dl className="flex flex-wrap gap-x-14 gap-y-5">{([["activeUsers", totals.users], ["listedMentors", totals.mentors], ["sessionsDone", totals.sessions]] as const).map(([k, n]) => <div key={k} className="flex flex-col-reverse"><dt className="text-muted">{t(k)}</dt><dd className="wide text-3xl font-bold">{n.toLocaleString(locale)}</dd></div>)}</dl></Section>
    </>
  );
}
