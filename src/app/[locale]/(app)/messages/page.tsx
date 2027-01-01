import { getTranslations } from "next-intl/server";
import { ConversationList } from "@/components/conversations";
import { Empty, PageTitle } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { listConversations } from "@/server/services/messaging";
import { currentView, requireActor } from "@/server/session";

export default async function Messages() {
  const [t, actor] = [await getTranslations(), await requireActor("/messages")];
  const [rows, view] = await Promise.all([listConversations(actor.id, 100), currentView(actor)]);
  return <><PageTitle title={t("msg.title")} />{rows.length ? <ConversationList rows={rows} tz={actor.timezone} /> : view === "mentor" ? <Empty title={t("msg.empty")}>{t("msg.emptyMentor")}</Empty> : <Empty title={t("msg.empty")} action={<Link href="/mentors" className="btn btn-primary">{t("nav.find")}</Link>}>{t("msg.emptyBody")}</Empty>}</>;
}
