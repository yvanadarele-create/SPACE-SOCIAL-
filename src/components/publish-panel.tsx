import { useTranslations } from "next-intl";
import { publishProfile, unpublishProfile } from "@/app/actions";
import { Link } from "@/i18n/navigation";
import type { Workspace } from "@/server/services/mentors";
import { Confirm } from "./confirm";
import { ActionForm, Submit } from "./form";
import { Badge } from "./ui";

const HREF: Record<string, string> = { availability: "/mentor/availability", experience: "/mentor/profile#records", photo: "/mentor/profile#photo" };
export const profileState = (w: Workspace) => (w.profile.published ? "published" : w.profile.applicationStatus === "approved" ? "hidden" : w.profile.applicationStatus) as "draft" | "submitted" | "rejected" | "published" | "hidden";

export function PublishPanel({ w, needsReview }: { w: Workspace; needsReview: boolean }) {
  const t = useTranslations("mentorApp");
  const state = profileState(w);
  return (
    <section className="sheet mb-10 p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="flex-1 basis-72">
          <h2 className="text-xl">{t("completion", { n: w.completion })}</h2>
          <div aria-hidden className="mt-3 h-2 max-w-sm overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-purple" style={{ width: `${w.completion}%` }} /></div>
          <p className="mt-3">{t(`state.${state}`)}</p>
          {state === "rejected" && w.profile.applicationNote && <p className="mt-2 border-l-2 border-violet pl-3"><strong className="block">{t("adminNote")}</strong><span className="whitespace-pre-line">{w.profile.applicationNote}</span></p>}
        </div>
        <div className="flex flex-wrap gap-2">
          {state === "published" ? <><Link href={`/mentors/${w.profile.slug}`} className="btn btn-plain">{t("viewPublic")}</Link><Confirm action={unpublishProfile} trigger={t("hide")} title={t("hideConfirm")} body={t("hideBody")} confirm={t("hide")} className="btn btn-quiet" /></>
            : w.canPublish && state !== "submitted" ? <ActionForm action={publishProfile} className=""><Submit>{t(state === "hidden" || !needsReview ? "publish" : "submit")}</Submit></ActionForm> : null}
        </div>
      </div>
      {w.missing.length > 0 && <><h3 className="mt-5 text-base">{t(w.canPublish || state === "published" ? "improve" : "missing")}</h3><ul className="mt-2 flex flex-wrap gap-2">{w.missing.map((m) => <li key={m}><Link href={HREF[m] ?? "/mentor/profile#basics"}><Badge tone="sky">{t(`step.${m}`)}</Badge></Link></li>)}</ul></>}
    </section>
  );
}
