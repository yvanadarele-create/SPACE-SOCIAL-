import { getLocale, getTranslations } from "next-intl/server";
import { readNotifications } from "@/app/actions";
import { ActionForm, Submit } from "@/components/form";
import { Badge, Empty, PageTitle } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { formatShort } from "@/lib/format";
import { listNotifications } from "@/server/notify";
import { requireActor } from "@/server/session";

export default async function Notifications() {
  const [t, locale, actor] = [await getTranslations(), await getLocale(), await requireActor("/notifications")];
  const rows = await listNotifications(actor.id, 100);
  return (
    <>
      <PageTitle title={t("notif.title")}>{rows.some((r) => !r.readAt) && <ActionForm action={readNotifications} className=""><Submit className="btn btn-plain">{t("notif.readAll")}</Submit></ActionForm>}</PageTitle>
      {rows.length ? <ul className="sheet overflow-hidden">{rows.map((n) => {
        const text = t(`notify.${n.type}` as "notify.booking_requested", { name: n.params.name ?? "", topic: n.params.topic ?? "" } as never);
        return (
          <li key={n.id} className="relative flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-line px-5 py-4 last:border-0 hover:bg-[#fbfaff]">
            <div className="flex-1 basis-60">{n.href ? <Link href={n.href} className={`after:absolute after:inset-0 hover:text-purple-deep ${n.readAt ? "" : "font-semibold"}`}>{text}</Link> : text}</div>{!n.readAt && <Badge tone="fuchsia">{t("notif.unread")}</Badge>}<span className="text-sm text-muted">{formatShort(n.createdAt, locale, actor.timezone)}</span>
          </li>);
      })}</ul> : <Empty title={t("notif.empty")}>{t("notif.emptyBody")}</Empty>}
    </>
  );
}
