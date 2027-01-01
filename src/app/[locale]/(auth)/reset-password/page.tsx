import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { resetPassword } from "@/app/actions";
import { ActionForm, Password, Submit } from "@/components/form";
import { Link } from "@/i18n/navigation";
import { one, type Query } from "@/lib/query";

export async function generateMetadata(): Promise<Metadata> { return { title: (await getTranslations("auth"))("resetTitle"), referrer: "no-referrer" }; }

export default async function Reset({ searchParams }: { searchParams: Query }) {
  const [t, q] = [await getTranslations("auth"), await searchParams];
  const token = one(q.token);
  if (!token || q.error) return <><h1 className="text-4xl">{t("badLink")}</h1><p className="mt-3 text-muted">{t("badLinkBody")}</p><Link href="/forgot-password" className="btn btn-primary mt-6">{t("newLink")}</Link></>;
  return (
    <><h1 className="mb-8 text-4xl">{t("resetTitle")}</h1>
      <ActionForm action={resetPassword} hidden={{ token }}><Password name="password" label={t("newPassword")} hint={t("passwordHint")} autoComplete="new-password" /><Submit className="btn btn-primary w-full">{t("resetSave")}</Submit></ActionForm></>
  );
}
