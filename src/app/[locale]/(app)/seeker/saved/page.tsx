import { getTranslations } from "next-intl/server";
import { toggleSaved } from "@/app/actions";
import { ActionForm, Submit } from "@/components/form";
import { MentorList, MentorRow } from "@/components/mentor-row";
import { Empty, PageTitle } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { mentorCards, savedMentorIds } from "@/server/services/discovery";
import { requireActor } from "@/server/session";

export default async function Saved() {
  const [t, actor] = [await getTranslations(), await requireActor()];
  const ids = await savedMentorIds(actor.id);
  const mentors = (await mentorCards(ids)).sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
  const gone = ids.length - mentors.length;
  return (
    <>
      <PageTitle title={t("dash.saved")} />
      {mentors.length > 0 && <MentorList>{mentors.map((m) => <MentorRow key={m.id} mentor={m} aside={<ActionForm action={toggleSaved} hidden={{ mentorId: m.id }} className=""><Submit className="btn btn-quiet btn-small" label={t("mentor.unsaveFor", { name: m.name })}>{t("common.remove")}</Submit></ActionForm>} />)}</MentorList>}
      {gone > 0 && <p className="mt-4 text-muted">{t("seeker.savedGone", { n: gone })}</p>}
      {!ids.length && <Empty title={t("seeker.savedEmpty")} action={<Link href="/mentors" className="btn btn-primary">{t("nav.find")}</Link>}>{t("seeker.savedEmptyBody")}</Empty>}
    </>
  );
}
