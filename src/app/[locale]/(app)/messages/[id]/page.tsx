import { Flag } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { sendMessage } from "@/app/actions";
import { ActionForm, Submit, Textarea } from "@/components/form";
import { BlockButton, ReportButton } from "@/components/safety";
import { Attachment, AttachFile } from "@/components/attachment";
import { ThreadEnd } from "@/components/thread-live";
import { Avatar } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { formatShort } from "@/lib/format";
import { one, type Query } from "@/lib/query";
import { orNotFound, uuidOr404 } from "@/server/page";
import { getConversation, markConversationRead } from "@/server/services/messaging";
import { requireActor } from "@/server/session";

export default async function Conversation({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Query }) {
  const id = uuidOr404((await params).id);
  const [t, locale, actor, q] = [await getTranslations(), await getLocale(), await requireActor(`/messages/${id}`), await searchParams];
  const before = one(q.before) ? new Date(one(q.before)!) : undefined;
  const c = await orNotFound(getConversation(actor, id, before && !isNaN(before.getTime()) ? before : undefined));
  await markConversationRead(actor, id);
  const lastMine = before ? undefined : c.messages.findLast((m) => m.senderId === actor.id);
  const reached = lastMine && (c.seen?.read && c.seen.read >= lastMine.createdAt ? "read" : c.seen?.delivered && c.seen.delivered >= lastMine.createdAt ? "delivered" : "sent");
  return (
    <div className="mx-auto max-w-3xl">
      <Link href="/messages" className="link">{t("msg.back")}</Link>
      <header className="mt-4 flex flex-wrap items-center gap-4 border-b border-line pb-4">
        <Avatar name={c.other.name} fileId={c.other.avatar} size={52} />
        <h1 className="flex-1 text-2xl">{c.other.listed && c.other.slug ? <Link href={`/mentors/${c.other.slug}`} className="hover:text-violet">{c.other.name}</Link> : c.other.name}</h1>
        <div className="flex"><ReportButton targetType="user" targetId={c.other.id} name={c.other.name} />{!c.blocked && <BlockButton userId={c.other.id} name={c.other.name} />}</div>
      </header>
      {c.more && <p className="mt-4 text-center"><Link href={`/messages/${id}?before=${encodeURIComponent(c.messages[0].createdAt.toISOString())}`} className="link">{t("msg.older")}</Link></p>}
      {c.messages.length ? (
        <ol className="space-y-4 py-6">{c.messages.map((m) => {
          const mine = m.senderId === actor.id;
          return (
            <li key={m.id} className={`group flex flex-col ${mine ? "items-end" : "items-start"}`}>
              <div className={`max-w-[85%] whitespace-pre-line rounded-2xl px-4 py-2.5 ${mine ? "rounded-br-sm bg-purple text-white" : "rounded-bl-sm border border-line bg-[#1d1a25] text-snow"}`}><span className="sr-only">{mine ? t("msg.you") : c.other.name}: </span>{m.body || (m.fileId ? null : <em>{t("msg.deleted")}</em>)}{m.fileId && <Attachment id={m.fileId} name={t(m.fileType?.startsWith("image/") ? "msg.picture" : "msg.document")} image={!!m.fileType?.startsWith("image/")} spaced={!!m.body} openLabel={t("msg.openFile")} />}</div>
              <div className="mt-1 flex items-center gap-1 text-sm text-muted"><time dateTime={m.createdAt.toISOString()}>{formatShort(m.createdAt, locale, actor.timezone)}</time>{m.id === lastMine?.id && reached && <span className="ml-1">{t(`msg.state.${reached}`)}</span>}{!mine && (m.body || m.fileId) && <ReportButton targetType="message" targetId={m.id} name={c.other.name} trigger={<Flag aria-hidden className="size-3.5" />} triggerLabel={t("msg.reportMessage")} className="rounded p-1.5 hover:bg-rose-soft" />}</div>
            </li>
          );
        })}</ol>
      ) : <p className="py-10 text-center text-muted">{t("msg.start")}</p>}
      {!before && <ThreadEnd count={c.messages.length} />}
      {c.blocked ? <p className="rounded-2xl bg-rose-soft px-4 py-3">{t("msg.blocked")}</p> : (
        <ActionForm action={sendMessage} hidden={{ conversationId: id }} resetOnSuccess className="sticky bottom-0 space-y-3 pb-4 pt-2">
          <div className="glass-solid rounded-3xl p-4"><Textarea name="body" label={t("msg.write")} rows={2} maxLength={4000} /><div className="mt-3 flex flex-wrap items-center justify-between gap-3">{c.canAttach ? <AttachFile label={t("msg.attach")} remove={t("msg.attachRemove")} hint={t("msg.attachHint")} /> : <span />}<Submit>{t("common.send")}</Submit></div></div>
          <p className="px-4 text-sm text-muted">{t("msg.safety")} <Link href="/messages/protection" className="link">{t("msg.safetyMore")}</Link></p>
        </ActionForm>
      )}
    </div>
  );
}
