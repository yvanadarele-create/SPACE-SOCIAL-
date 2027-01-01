import { getTranslations } from "next-intl/server";
import { contact } from "@/app/actions";
import { getActor } from "@/server/session";
import { ActionForm, Input, Select, Submit, Textarea } from "./form";
import { Note } from "./ui";

const TOPICS = ["account", "booking", "payment", "safety", "privacy", "other"] as const;
export async function ContactForm({ source = "contact" }: { source?: "contact" | "assistant" }) {
  const [t, actor] = await Promise.all([getTranslations("contact"), getActor()]);
  return (
    <ActionForm action={contact} hidden={{ source }} className="max-w-xl space-y-5" sent={<Note tone="emerald">{t("sent")}</Note>}>
      <div className="grid gap-5 sm:grid-cols-2"><Input name="name" label={t("name")} autoComplete="name" defaultValue={actor?.displayName} maxLength={80} /><Input name="email" type="email" label={t("email")} autoComplete="email" defaultValue={actor?.email} /></div>
      <Select name="topic" label={t("topic")} options={TOPICS.map((v) => ({ value: v, label: t(`topics.${v}`) }))} />
      <Textarea name="message" label={t("message")} rows={6} maxLength={3000} />
      <Submit>{t("submit")}</Submit>
    </ActionForm>
  );
}
