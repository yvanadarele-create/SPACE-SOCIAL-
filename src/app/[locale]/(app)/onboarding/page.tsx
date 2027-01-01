import { getTranslations } from "next-intl/server";
import { becomeMentor, finishOnboarding } from "@/app/actions";
import { ActionForm, Check, Submit } from "@/components/form";
import { PreferencesForm } from "@/components/preferences";
import { PageTitle } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { one, type Query } from "@/lib/query";
import { requireActor } from "@/server/session";

export default async function Onboarding({ searchParams }: { searchParams: Query }) {
  const [t, actor, q] = [await getTranslations(), await requireActor(), await searchParams];
  if (one(q.as) === "mentor" && !actor.roles.includes("mentor")) return (
    <>
      <PageTitle title={t("onboarding.mentorTitle")} lead={t("onboarding.mentorLead")} />
      <ActionForm action={becomeMentor} className="sheet space-y-5 p-5 sm:p-6">
        <Check name="mentorTerms" label={t.rich("become.terms", { terms: (c) => <Link href="/legal/mentor-terms" target="_blank" className="link">{c}</Link> })} />
        <div className="flex flex-wrap gap-2"><Submit>{t("onboarding.startProfile")}</Submit><Link href="/onboarding" className="btn btn-plain">{t("onboarding.orSeeker")}</Link></div>
      </ActionForm>
    </>
  );
  return (
    <>
      <PageTitle title={t("onboarding.title", { name: actor.displayName })} lead={t("onboarding.lead")} />
      <div className="sheet p-5 sm:p-6"><PreferencesForm actor={actor} action={finishOnboarding}><div className="flex flex-wrap gap-2"><Submit>{t("onboarding.finish")}</Submit><Link href="/seeker" className="btn btn-quiet">{t("onboarding.skip")}</Link></div></PreferencesForm></div>
    </>
  );
}
