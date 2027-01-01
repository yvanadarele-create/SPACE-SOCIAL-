import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { formatShort } from "@/lib/format";
import type { listConversations } from "@/server/services/messaging";
import { Avatar } from "./ui";

export function ConversationList({ rows, tz }: { rows: Awaited<ReturnType<typeof listConversations>>; tz: string }) {
  const t = useTranslations(), locale = useLocale();
  return (
    <ul className="sheet overflow-hidden">
      {rows.map((c) => (
        <li key={c.id} className="relative flex items-center gap-4 border-b border-line px-5 py-4 last:border-0 hover:bg-white/[.04]">
          <Avatar name={c.otherName} fileId={c.otherAvatar} size={44} />
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline justify-between gap-3"><Link href={`/messages/${c.id}`} className={`truncate after:absolute after:inset-0 hover:text-violet ${c.unread ? "font-bold" : "font-semibold"}`}>{c.otherName}</Link><span className="shrink-0 text-sm text-muted">{formatShort(c.lastMessageAt, locale, tz)}</span></div>
            <p className={`truncate ${c.unread ? "font-medium" : "text-muted"}`}>{c.preview || t(c.previewFile ? "msg.file" : "msg.deleted")}</p>
          </div>
          {c.unread > 0 && <span className="rounded-full bg-rose px-2 text-sm font-bold text-black"><span aria-hidden>{c.unread}</span><span className="sr-only">{t("nav.unread", { n: c.unread })}</span></span>}
        </li>
      ))}
    </ul>
  );
}
