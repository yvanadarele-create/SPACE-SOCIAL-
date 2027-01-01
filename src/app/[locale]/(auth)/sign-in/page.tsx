import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { signIn } from "@/app/actions";
import { ActionForm, Input, Password, Submit } from "@/components/form";
import { Note } from "@/components/ui";
import { Link, redirect } from "@/i18n/navigation";
import { one, type Query } from "@/lib/query";
import { getActor } from "@/server/session";

export async function generateMetadata(): Promise<Metadata> { return { title: (await getTranslations("auth"))("signIn") }; }

export default async function SignIn({ searchParams }: { searchParams: Query }) {
  const [t, q] = [await getTranslations("auth"), await searchParams];
  if (await getActor()) redirect({ href: "/dashboard", locale: await getLocale() });
  return (
    <>
      <h1 className="text-4xl">{t("signIn")}</h1>
      <p className="mb-8 mt-3 text-muted">{t("new")} <Link href="/sign-up" className="link font-medium">{t("create")}</Link></p>
      {one(q.reset) === "done" && <div className="mb-5" role="status"><Note tone="emerald">{t("resetDone")}</Note></div>}
      <ActionForm action={signIn} hidden={{ next: one(q.next) ?? "" }}>
        <Input name="email" type="email" inputMode="email" label={t("email")} autoComplete="email" />
        <Password name="password" label={t("password")} autoComplete="current-password" />
        <Submit className="btn btn-primary w-full">{t("signIn")}</Submit>
      </ActionForm>
      <p className="mt-5"><Link href="/forgot-password" className="link">{t("forgot")}</Link></p>
    </>
  );
}
