import { getLocale, getTranslations } from "next-intl/server";
import { addDayOff, removeDayOff } from "@/app/actions";
import { AvailabilityEditor } from "@/components/availability-editor";
import { ActionForm, Input, Submit } from "@/components/form";
import { PageTitle, Quiet, Section } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { formatDate, weekdayName } from "@/lib/format";
import { minutesToClock } from "@/lib/time";
import { getMentorWorkspace } from "@/server/services/mentors";
import { requireMentor } from "@/server/session";

export default async function Availability() {
  const [t, locale, actor] = [await getTranslations("mentorApp"), await getLocale(), await requireMentor()];
  const c = await getTranslations("common"), d = await getTranslations("dash");
  const w = (await getMentorWorkspace(actor.id))!;
  const today = new Date().toISOString().slice(0, 10);
  return (
    <>
      <PageTitle title={d("availability")} lead={<>{t("hoursLead", { tz: actor.timezone.replaceAll("_", " ") })} <Link href="/settings" className="link">{t("changeTz")}</Link></>} />
      <Section><AvailabilityEditor initial={w.windows.map((x) => ({ weekday: x.weekday, start: minutesToClock(x.startMinute), end: minutesToClock(x.endMinute % 1440) }))} labels={{ days: [1, 2, 3, 4, 5, 6, 7].map((n) => weekdayName(n, locale)), add: t("addHours"), closed: t("closed"), start: t("start"), end: t("end"), remove: t("removeHours"), save: t("saveHours") }} /></Section>
      <Section title={t("daysOff")}>
        <p className="mb-5 text-muted">{t("daysOffBody")}</p>
        {w.daysOff.length ? <ul className="mb-6 divide-y divide-line">{w.daysOff.filter((x) => x >= today).map((day) => <li key={day} className="flex items-center justify-between gap-3 py-2"><span>{formatDate(new Date(`${day}T12:00:00Z`), locale, "UTC")}</span><ActionForm action={removeDayOff} hidden={{ day }} className=""><Submit className="btn btn-quiet btn-small" label={`${c("remove")}: ${formatDate(new Date(`${day}T12:00:00Z`), locale, "UTC")}`}>{c("remove")}</Submit></ActionForm></li>)}</ul> : <div className="mb-6"><Quiet>{t("noDaysOff")}</Quiet></div>}
        <ActionForm action={addDayOff} resetOnSuccess className="flex max-w-md flex-wrap items-end gap-3"><Input name="day" type="date" min={today} label={t("dayOff")} className="flex-1 basis-44" /><Submit className="btn btn-plain">{t("addDayOff")}</Submit></ActionForm>
      </Section>
    </>
  );
}
