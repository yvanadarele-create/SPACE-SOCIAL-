import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { forgotPassword } from "@/app/actions";
import { ActionForm, Input, Submit } from "@/components/form";
import { Note } from "@/components/ui";

export async function generateMetadata(): Promise<Metadata> { return { title: (await getTranslations("auth"))("forgotTitle") }; }

export default async function Forgot() {
  const t = await getTranslations();
  return (
    <>
      <h1 className="text-4xl">{t("auth.forgotTitle")}</h1><p className="mb-8 mt-3 text-muted">{t("auth.forgotBody")}</p>
      <ActionForm action={forgotPassword} sent={<Note tone="emerald">{t("done.resetSent")}</Note>}><Input name="email" type="email" inputMode="email" label={t("auth.email")} autoComplete="email" /><Submit className="btn btn-primary w-full">{t("auth.sendLink")}</Submit></ActionForm>
    </>
  );
}
